# isotropic-router

[![npm version](https://img.shields.io/npm/v/isotropic-router.svg)](https://www.npmjs.com/package/isotropic-router)
[![License](https://img.shields.io/npm/l/isotropic-router.svg)](https://github.com/ibi-group/isotropic-router/blob/main/LICENSE.md)
![](https://img.shields.io/badge/tests-passing-brightgreen.svg)
![](https://img.shields.io/badge/coverage-100%25-brightgreen.svg)

A client-side router for [isotropic-component](https://www.npmjs.com/package/isotropic-component). The router is a component that shows the page for the current address, and every page is a component too.

## Why Use This?

- **Normal Browser Behavior**: Links, the back and forward buttons, reloading, and opening links in new tabs all work
- **Pages Keep Their State**: Going back shows the previous page as it was, including its scroll position
- **Order-Independent Routes**: The most specific route is used, no matter how the routes are ordered
- **Hash or Path Addresses**: Hash addresses work with any static file server. Path addresses look nicer but need support from the server
- **Redirects**: An old address leads to a new one, or to a login page
- **Unsaved Changes**: Every navigation can be prevented and repeated later, including the back and forward buttons
- **Observable**: The address, path, query, and page are state, so templates update when they change

## Installation

```bash
npm install isotropic-router
```

## Usage

```javascript
import _Component from 'isotropic-component';
import _HomePage from './home-page.js';
import _make from 'isotropic-make';
import _MissingPage from './missing-page.js';
import _Router from 'isotropic-router';
import _UserListPage from './user-list-page.js';
import _UserPage from './user-page.js';

const _Application = _make('Application', _Component, {
    _initialize () {
        this.router = _Router({
            parent: this,
            routeByPattern: {
                '*': _MissingPage,
                '/': _HomePage,
                '/user': _UserListPage,
                '/user/:id': {
                    constructorFunction: _UserPage,
                    parentAddress: '/user'
                }
            }
        });
    },
    _template () {
        return _Component.html`
            <header><a href=${this.router.hrefOf('/')}>Home</a></header>
            <main>${this._component({
                component: this.router
            })}</main>
        `;
    }
}, {
    _state: {
        router: {
            initFunction: () => null
        }
    }
});

_Application({
    element: document.body
});
```

Route parameters are passed to the constructor function of the page. The page for `/user/12` is created with `{ id: '12' }`, so `_UserPage` needs a state property named `id`.

The router provides itself as context, so any component on a page can read it:

```javascript
{
    _computed: _Component.fromContext('router')
}
```

Use only one router per document.

## Routes

`routeByPattern` is an object. Each key is a pattern with the syntax of [isotropic-route-table](https://www.npmjs.com/package/isotropic-route-table), which is based on the `URLPattern` web standard. Each value is a function that creates the page, or an object:

- **constructorFunction** (Function): Creates the page. It's called with the parameters and the `parent`.
- **parentAddress** (Function or String, optional): Where `back()` goes when there's no previous page. Default: `'/'`
- **redirectAddress** (Function or String, optional): See [Redirects](#redirects).

Both addresses can be the pattern of another route. Its parameters are filled in with the same parameters, so the parent of `/user/:id/note` can be `/user/:id`. If that isn't enough, use a function. It's called with an object with the parameters, and it returns an address.

A slash at the end of an address is ignored, so `/user/` is the same as `/user`. Without a matching route, `page` is `null` and nothing is shown. Use the pattern `*` to show something else.

The case of letters matters unless `ignoreCase` is `true`.

### Redirects

```javascript
_Router({
    routeByPattern: {
        '/login': _LoginPage,
        '/member/:id': {
            redirectAddress: '/user/:id'
        },
        '/settings': {
            constructorFunction: _SettingsPage,
            redirectAddress: (parameterByName, {
                address
            }) => (
                session.user ?
                    null :
                    `/login?${new URLSearchParams({
                        next: address
                    })}`
            )
        },
        '/user/:id': _UserPage
    }
});
```

The first redirect is for old links. The second one only applies while nobody is logged in, because a function can return `null` to show the page. Its second argument has the address that would be shown.

The query and the fragment are kept unless the new address has its own. The old address isn't added to the history, so the back button works as expected. Redirects also apply when a user goes back to a page.

### Loading a Page on Demand

A page can load its code when it's needed. The bundler puts the code for that page in a separate file:

```javascript
const _lazyPage = loadFunction => _make('LazyPage', _Component, {
    async _initialize (config) {
        const {
            default: _Page
        } = await loadFunction();

        this.content = _Page({
            ...config,
            parent: this
        });
    },
    _template () {
        return this._component({
            component: this.content
        });
    }
}, {
    _state: {
        content: {
            initFunction: () => null
        }
    }
});

_Router({
    routeByPattern: {
        '/admin': _lazyPage(() => import('./admin-page.js'))
    }
});
```

## Navigation

### Links

Use `hrefOf()` for the `href` attribute of a link. A click on a link to one of the routes shows the page without loading the document again.

```javascript
_Component.html`<a href=${this.router.hrefOf('/user/12')}>Ann</a>`;
```

The result always stays on the same website. Even an address that comes from a user, such as `//example.com`, can't lead somewhere else.

The router doesn't interfere with other links, with links that have a `download` or `target` attribute, or with clicks that open a new tab or window.

### Methods

```javascript
router.navigate('/user/12');

// Create the address from the pattern of a route. This encodes the parameters.
router.navigate(router.createAddress('/user/:name', {
    name: 'a/b'
}));

// Change only the query. The page stays.
router.navigate('?search=ann');

// Replace the current address instead of adding to the history
router.navigate('/user/12', {
    replace: true
});

router.back();
```

- A new page is created for a new path. The previous page is no longer shown, but it keeps its state for going back.
- When only the query changes, the page stays. It can react to `router.query`.
- Navigating to the current address creates the page again.
- Going back destroys the page that was left. Going forward creates it again.

Up to 10 previous pages are kept. Use `keptPageCount` to change that.

A page that isn't shown can still observe the router. Its template doesn't render, but its event listeners and computed properties also react to the addresses of other pages. Check `isConnected` if that matters.

### Fragments

`router.navigate('/document#example')` and links with a fragment scroll to the element that has the `id`, and focus it if it's focusable. A link to a fragment of the current page, such as `<a href="#example">`, scrolls without changing the page. Going to the same fragment again doesn't add another entry to the history of the browser.

### Preventing Navigation

The router publishes a `navigate` event before it goes to another address. It doesn't matter if that's because of a link, a method, the browser's back and forward buttons, or an address that the user entered. Prevent the event to stay on the page. To continue later, pass the event's data to `navigate()`.

This page asks before unsaved changes are lost:

```javascript
const _EditPage = _make('EditPage', _Component, {
    _continue () {
        const {
            address,
            ...config
        } = this.waitingNavigation;

        this.hasUnsavedChanges = false;
        this.waitingNavigation = null;
        this.router.navigate(address, config);
    },
    _destroy (...args) {
        this._subscription.unsubscribe();
        Reflect.apply(_Component.prototype._destroy, this, args);
    },
    _initialize () {
        this._subscription = this.router.before('navigate', event => {
            if (this.hasUnsavedChanges && this.isConnected) {
                event.prevent();
                this.waitingNavigation = event.data;
            }
        });

        // This is for closing the tab, reloading, and links to other websites. The browser shows its own message.
        globalThis.addEventListener('beforeunload', event => {
            if (this.hasUnsavedChanges) {
                event.preventDefault();
            }
        }, {
            signal: this._signal
        });
    },
    _template () {
        return _Component.html`
            <textarea @input=${() => {
                this.hasUnsavedChanges = true;
            }}></textarea>
            ${this.waitingNavigation ?
                _Component.html`
                    <dialog ${_Component.modal(true)} @close=${() => {
                        this.waitingNavigation = null;
                    }}>
                        <p>Leave without saving?</p>
                        <button @click=${() => {
                            this._continue();
                        }}>Leave</button>
                        <button @click=${() => {
                            this.waitingNavigation = null;
                        }}>Stay</button>
                    </dialog>
                ` :
                _Component.nothing}
        `;
    }
}, {
    _computed: _Component.fromContext('router'),
    _state: {
        hasUnsavedChanges: {
            initFunction: () => false
        },
        waitingNavigation: {
            initFunction: () => null
        }
    }
});
```

The browser doesn't ask before it goes back or forward. It has already changed the address when the router finds out. If the event is prevented, the router makes the browser return, so the address bar can show the other address for a moment. The page isn't affected by this.

### Title and Focus

The router doesn't change the title of the document. Subscribe to `pageChange` to do that:

```javascript
router.after('pageChange', ({
    data: {
        newValue: page
    },
    publisher
}) => {
    if (publisher === router) {
        document.title = page?.title ?? 'My Application';
    }
});
```

After a link was clicked, a screen reader doesn't know that there's a new page. Focus its heading so that it's announced:

```javascript
_Component.html`<h1 tabindex="-1" ${_Component.autofocus()}>${this.title}</h1>`;
```

## Address Types

By default, the address is in the hash of the URL: `https://example.com/#/user/12`

With the `base` option, the address is in the path of the URL. The server has to respond with the same HTML document for every path below the base.

| `base` | URL |
| --- | --- |
| `'/'` | `https://example.com/user/12` |
| `'/garden'` | `https://example.com/garden/user/12` |

## Scroll Positions

A new page starts at the top, or at the [fragment](#fragments) of its address. Going back restores the scroll position of the window, of any element on the page, and of any element that contains the router. Going forward creates the page again, so only the position of the window is restored.

A page's elements are created again when it's shown again. Anything a user typed is lost unless it's also in the state of the page.

## API

### Router(config)

- **base** (String, optional): The part of the path that comes before the address, beginning with a slash. See [Address Types](#address-types).
- **ignoreCase** (Boolean, optional): Whether the case of letters in a path doesn't matter. Default: `false`
- **keptPageCount** (Number, optional): How many previous pages to keep. Default: `10`
- **routeByPattern** (Object): See [Routes](#routes).

### Properties

These are all state or computed from state.

- **address**: The path and the query.
- **page**: The current page component, or `null` if there isn't a matching route.
- **path**: The path.
- **query**: The query as a `URLSearchParams` object.

### Methods

- **back()**: Goes to the previous page. If the user arrived at the current page from somewhere else, goes to the route's `parentAddress`. Returns the router.
- **createAddress(pattern, parameterByName)**: Returns the address for the pattern of a route and its parameters. See [isotropic-route-table](https://www.npmjs.com/package/isotropic-route-table#creating-paths).
- **hrefOf(address)**: Returns the `href` for a link to an address, including its fragment. A relative address, such as `'?page=2'`, is based on the current address.
- **navigate(address, { delta, replace })**: Goes to an address. Returns the router.
  - **delta** (Number, optional): How many entries to move in the browser's history. This is only for repeating a [prevented navigation](#preventing-navigation). Default: `0`
  - **replace** (Boolean, optional): Whether to replace the current address instead of adding to the history. Default: `false`

### Protected Members

- **_router**: Default configuration, as a [property chain](https://www.npmjs.com/package/isotropic-property-chainer). For example, a subclass can use `_router: { keptPageCount: 3 }`.

### Events

| Event | Data | Description |
| --- | --- | --- |
| `navigate` | `{ address, delta, replace }` | The router is about to go to another address. `delta` is negative for the back button and positive for the forward button. Prevent it in the `before` stage to stay at the current address |
| `addressChange`, `pageChange` | | Published by [isotropic-state](https://www.npmjs.com/package/isotropic-state) |

## Browser Support

The router uses [URLPattern](https://developer.mozilla.org/en-US/docs/Web/API/URLPattern), which is available in Chrome 95, Firefox 142, Safari 26, and later versions. A polyfill can be loaded the same way as a polyfill for `Temporal`. See [Using Isotropic in a Browser](https://www.npmjs.com/package/isotropic#using-isotropic-in-a-browser), which also has information about bundlers.

The router stores its position in `history.state`.

## Troubleshooting

**"Too many redirects"** Two routes redirect to each other. The addresses are in the `details` of the error.

**`this.router` is `null` in an event listener.** The router publishes some events while it's being constructed, before it's assigned.

## Integration with Other Isotropic Modules

- **isotropic-component**: The base class of the router and of every page
- **isotropic-route-table**: Finds the route for a path
- **isotropic-state-context**: Provides the router to every component below it

## Contributing

Please refer to [CONTRIBUTING.md](https://github.com/ibi-group/isotropic-router/blob/main/CONTRIBUTING.md) for information on how to contribute.

## Issues

Please refer to the [issue tracker](https://github.com/ibi-group/isotropic-router/issues).

## License

BSD-3-Clause
