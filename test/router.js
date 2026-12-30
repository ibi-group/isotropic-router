import '@happy-dom/global-registrator/register.js';
import _chai from 'isotropic-dev-dependencies/lib/chai.js';
import _Component from 'isotropic-component';
import _Error from 'isotropic-error';
import _later from 'isotropic-later';
import _make from 'isotropic-make';
import _Router from '../lib/router.js';
import _settle from 'isotropic-component/lib/settle.js';
import _showComponent from 'isotropic-component/lib/show-component.js';
import _test from 'node:test';

const _ForgetfulRouter = _make('ForgetfulRouter', _Router, {
        _router: {
            keptPageCount: 0
        }
    }),
    _Page = _make('Page', _Component, {
        _template () {
            return _Component.html`<p>${this.name} ${this.id} ${this.router.query.get('search') ?? ''} ${this.note}</p>`;
        }
    }, {
        _computed: {
            router () {
                return this.getContext({
                    key: 'router'
                });
            }
        },
        _state: {
            id: {
                initFunction: () => 'nobody'
            },
            name: {
                initFunction: () => 'page'
            },
            note: {
                initFunction: () => ''
            }
        }
    }),

    _namedPage = name => config => _Page({
        name,
        ...config
    }),
    _routeByPattern = {
        '/': _namedPage('home'),
        '/file/*': _namedPage('file'),
        '/user': _namedPage('users'),
        '/user/:id': {
            constructorFunction: _namedPage('user'),
            parentAddress: '/user'
        },
        '/user/:id/note/:name?': {
            constructorFunction: _Page,
            parentAddress: ({
                id
            }) => `/user/${id}`
        },
        '/user/:id/picture/:name': {
            constructorFunction: _namedPage('picture'),
            parentAddress: '/user/:id'
        }
    },
    // If a navigation is prevented, the browser arrives twice.
    _travel = async (go, arrivalCount = 1) => {
        const lastArrival = Promise.withResolvers(),
            listener = () => {
                arrivalCount -= 1;

                if (!arrivalCount) {
                    globalThis.removeEventListener('popstate', listener);
                    lastArrival.resolve();
                }
            };

        globalThis.addEventListener('popstate', listener);
        go();
        await lastArrival.promise;
        await _settle();
    },
    _visit = async (address, config) => {
        history.replaceState(null, '', address);

        const shown = await _showComponent(_Router, {
            routeByPattern: _routeByPattern,
            ...config
        });

        return {
            ...shown,
            clickOn: ({
                link: attributes,
                ...options
            }) => {
                const link = document.createElement('a');

                let isFollowed;

                // This is after the listener of the router. Preventing the default keeps happy-dom from leaving the document.
                globalThis.addEventListener('click', event => {
                    isFollowed = event.defaultPrevented;
                    event.preventDefault();
                }, {
                    once: true
                });

                for (const name of Object.keys(attributes)) {
                    link.setAttribute(name, attributes[name]);
                }

                document.body.append(link);
                link.dispatchEvent(new MouseEvent('click', {
                    bubbles: true,
                    cancelable: true,
                    ...options
                }));
                link.remove();

                return isFollowed;
            },
            router: shown.component,
            text: () => shown.element.textContent.replaceAll(/\s+/gv, ' ').trim()
        };
    };

globalThis.happyDOM.settings.navigation.disableMainFrameNavigation = true;
globalThis.happyDOM.setURL('http://localhost/');

_test.describe('Router', () => {
    _test.it('should show the page of an address and pass the parameters to it', async () => {
        const {
            router,
            text
        } = await _visit('/#/user/12');

        _chai.expect(text()).to.equal('user 12');
        router.navigate('/user');
        await _settle();
        _chai.expect(text()).to.equal('users nobody');
        _chai.expect(location.hash).to.equal('#/user');
        router.navigate('/user/J%C3%BCrgen/');
        await _settle();
        _chai.expect(text()).to.equal('user Jürgen');
        _chai.expect(router.path).to.equal('/user/J%C3%BCrgen');
        router.navigate('/user/50%');
        await _settle();
        _chai.expect(text()).to.equal('user 50%');
        router.navigate('/nowhere');
        await _settle();
        _chai.expect(router.page).to.equal(null);
        _chai.expect(text()).to.equal('');
        router.destroy();
    });

    _test.it('should use the most specific route', async () => {
        const {
            router,
            text
        } = await _visit('/', {
            routeByPattern: {
                '*': _namedPage('missing'),
                '/': _namedPage('home'),
                '/:any': _namedPage('any'),
                '/file/new': _namedPage('new file')
            }
        });

        _chai.expect(text()).to.match(/^home/v);
        router.navigate('/file/new');
        _chai.expect(text()).to.match(/^new file/v);
        router.navigate('/user');
        _chai.expect(text()).to.match(/^any/v);
        router.navigate('/user/old');
        _chai.expect(text()).to.match(/^missing/v);
        router.destroy();
    });

    _test.it('should not create a page before it renders', async () => {
        const seen = [];

        history.replaceState(null, '', '/#/user/7');

        {
            const {
                component,
                text
            } = await _showComponent(_make('Application', _Component, {
                _initialize () {
                    this.after('pageChange', ({
                        data: {
                            newValue
                        }
                    }) => {
                        seen.push(newValue === this.router.page);
                    });
                    this.router = _Router({
                        parent: this,
                        routeByPattern: _routeByPattern
                    });
                    _chai.expect(this.router.address).to.equal('/user/7');
                },
                _template () {
                    return this._component({
                        component: this.router
                    });
                }
            }, {
                _state: {
                    router: {
                        initFunction: () => null
                    }
                }
            }));

            _chai.expect(text).to.equal('user 7');
            _chai.expect(seen).to.deep.equal([
                true
            ]);
            component.router.navigate('/user');
            _chai.expect(component.element.textContent).to.match(/users/v);
            component.router.destroy();
        }

        {
            const router = _Router({
                routeByPattern: _routeByPattern
            });

            router.navigate('/user/1');
            router.navigate('/user');
            router.element = document.createElement('div');
            await _settle();
            _chai.expect(router.element.textContent.trim()).to.equal('users nobody');
            router.destroy();
        }
    });

    _test.it('should keep the previous page for going back', async () => {
        const {
                router,
                text
            } = await _visit('/'),

            {
                page: home
            } = router;

        home.note = 'half written';
        router.navigate('/user/1');

        {
            const {
                page: user
            } = router;

            _chai.expect(home.isConnected).to.equal(false);
            _chai.expect(user.isConnected).to.equal(true);
            await _travel(() => router.back());
            _chai.expect(router.page).to.equal(home);
            _chai.expect(text()).to.equal('home nobody half written');
            _chai.expect(user.destroyed).to.equal(true);
            await _travel(() => history.forward());
            _chai.expect(text()).to.equal('user 1');
            _chai.expect(router.page).to.not.equal(user);
            router.destroy();
            _chai.expect(home.destroyed).to.equal(true);
        }
    });

    _test.it('should create new elements for every page, even if two pages have the same class', async () => {
        const {
                element,
                router
            } = await _visit('/#/user/12'),
            paragraph = element.querySelector('p');

        paragraph.title = 'changed';
        router.navigate('/user/13');
        _chai.expect(element.querySelector('p')).to.not.equal(paragraph);
        await _travel(() => router.back());
        _chai.expect(element.querySelector('p').title).to.equal('');
        router.destroy();
    });

    _test.it('should restore the scroll positions of elements', async () => {
        const {
                element,
                router
            } = await _visit('/'),
            scrolls = [],
            {
                page: home
            } = router,
            {
                Element: {
                    prototype: elementPrototype
                }
            } = globalThis,
            {
                scrollTo: originalScrollTo
            } = elementPrototype;

        element.querySelector('p').scrollTop = 70;
        elementPrototype.scrollTo = function ({
            left,
            top
        }) {
            if (top) {
                scrolls.push([
                    this.textContent.trim(),
                    left,
                    top
                ]);
            }
        };

        router.navigate('/user');
        await _travel(() => router.back());
        _chai.expect(router.page).to.equal(home);
        _chai.expect(scrolls).to.deep.equal([[
            'home nobody',
            0,
            70
        ]]);
        element.querySelector('p').scrollTop = 70;
        router.navigate('/user');
        home._template = () => _Component.html`nothing`;
        home.template = _Component.recompute;
        await _travel(() => router.back());
        _chai.expect(scrolls.length).to.equal(1);
        elementPrototype.scrollTo = originalScrollTo;
        router.destroy();
    });

    _test.it('should keep the page when only the query changes', async () => {
        const {
                router,
                text
            } = await _visit('/#/user?search=a'),

            {
                page
            } = router;

        page.note = 'kept';
        _chai.expect(text()).to.equal('users nobody a');
        router.navigate('?search=ann', {
            replace: true
        });
        await _settle();
        _chai.expect(router.page).to.equal(page);
        _chai.expect(text()).to.equal('users nobody ann kept');
        router.navigate('?search=bob');
        await _settle();
        _chai.expect(text()).to.equal('users nobody bob kept');
        await _travel(() => router.back());
        _chai.expect(router.page).to.equal(page);
        _chai.expect(page.destroyed).to.equal(false);
        _chai.expect(text()).to.equal('users nobody ann kept');
        router.destroy();
    });

    _test.it('should create the page again when navigating to the same address', async () => {
        const {
            router
        } = await _visit('/');

        router.navigate('/user/1');

        {
            const {
                page
            } = router;

            router.navigate('/user/1');
            _chai.expect(router.page).to.not.equal(page);
            _chai.expect(page.destroyed).to.equal(true);
            await _travel(() => router.back());
            _chai.expect(router.path).to.equal('/');
            router.destroy();
        }
    });

    _test.it('should replace the current page', async () => {
        const {
            router
        } = await _visit('/');

        router.navigate('/user/1');

        {
            const {
                page
            } = router;

            router.navigate('/user/2', {
                replace: true
            });
            _chai.expect(page.destroyed).to.equal(true);
            await _travel(() => router.back());
            _chai.expect(router.path).to.equal('/');
            router.destroy();
        }
    });

    _test.it('should go back to the parent address when there is no previous page', async () => {
        const {
            router,
            text
        } = await _visit('/#/user/12/note/');

        _chai.expect(text()).to.equal('page 12');
        router.back();
        _chai.expect(router.address).to.equal('/user/12');
        router.back();
        _chai.expect(router.address).to.equal('/user');
        router.back();
        _chai.expect(router.address).to.equal('/');
        router.back();
        _chai.expect(router.address).to.equal('/');
        _chai.expect(text()).to.equal('home nobody');
        router.navigate('/user/a%2Fb/picture/c', {
            replace: true
        });
        router.back();
        _chai.expect(router.address).to.equal('/user/a%2Fb');
        router.navigate('/nowhere');
        router.destroy();
    });

    _test.it('should go back from an address without a route', async () => {
        const {
            router
        } = await _visit('/#/nowhere');

        router.back();
        _chai.expect(router.address).to.equal('/');
        router.destroy();
    });

    _test.it('should still go back after a reload', async () => {
        const {
            router
        } = await _visit('/');

        router.navigate('/user');
        router.navigate('/user/1');
        router.destroy();

        {
            const {
                component: reloaded,
                element
            } = await _showComponent(_Router, {
                routeByPattern: _routeByPattern
            });

            _chai.expect(reloaded.path).to.equal('/user/1');
            await _travel(() => reloaded.back());
            _chai.expect(reloaded.path).to.equal('/user');
            _chai.expect(element.textContent).to.match(/users/v);
            await _travel(() => reloaded.back());
            await _travel(() => history.go(2));
            _chai.expect(reloaded.path).to.equal('/user/1');
            reloaded.destroy();
        }
    });

    _test.it('should destroy pages that are further away than keptPageCount', async () => {
        const {
                router
            } = await _visit('/', {
                keptPageCount: 1
            }),

            {
                page: home
            } = router;

        router.navigate('/user');

        {
            const {
                page: users
            } = router;

            router.navigate('/user/1');
            _chai.expect(home.destroyed).to.equal(true);
            _chai.expect(users.destroyed).to.equal(false);
            await _travel(() => router.back());
            _chai.expect(router.page).to.equal(users);
            await _travel(() => router.back());
            _chai.expect(router.path).to.equal('/');
            _chai.expect(router.page.destroyed).to.equal(false);
            router.destroy();
        }
    });

    _test.it('should use the keptPageCount of a subclass', async () => {
        const {
            component: router
        } = await _showComponent(_ForgetfulRouter, {
            routeByPattern: _routeByPattern
        });

        router.navigate('/user');

        {
            const {
                page: users
            } = router;

            router.navigate('/user/1');
            _chai.expect(users.destroyed).to.equal(true);
            _chai.expect(router.query.get('search')).to.equal(null);
            router.destroy();
        }
    });

    _test.it('should reset and restore the scroll positions of elements around it', async () => {
        const main = document.createElement('main'),
            scrolls = [];

        history.replaceState(null, '', '/');
        main.scrollTo = ({
            behavior,
            left,
            top
        }) => {
            scrolls.push([
                behavior,
                left,
                top
            ]);
            main.scrollTop = top;
        };

        document.body.append(main);

        {
            const router = _Router({
                element: main,
                routeByPattern: _routeByPattern
            });

            await _settle();
            main.scrollTop = 70;
            router.navigate('/user');
            _chai.expect(main.scrollTop).to.equal(0);
            await _travel(() => router.back());
            _chai.expect(main.scrollTop).to.equal(70);

            // An element that was at the top goes back to the top.
            main.scrollTop = 0;
            router.navigate('/user');
            main.scrollTop = 80;
            await _travel(() => router.back());
            _chai.expect(main.scrollTop).to.equal(0);

            // Every entry of the same page has its own position.
            router.navigate('?search=x');
            main.scrollTop = 90;
            router.navigate('?search=y');
            _chai.expect(main.scrollTop).to.equal(90);
            main.scrollTop = 100;
            await _travel(() => router.back());
            _chai.expect(main.scrollTop).to.equal(90);
            await _travel(() => router.back());
            _chai.expect(main.scrollTop).to.equal(0);

            // Without this behavior, the style of the page could turn it into an animation.
            _chai.expect(scrolls.every(([
                behavior
            ]) => behavior === 'instant')).to.equal(true);
            router.destroy();
            main.remove();
        }
    });

    _test.it('should show a new page at the top when the browser goes to it', async () => {
        const main = document.createElement('main'),
            scrolls = [];

        history.replaceState(null, '', '/');
        document.body.append(main);

        {
            const router = _Router({
                element: main,
                routeByPattern: _routeByPattern
            });

            await _settle();
            router.navigate('/user');
            await _travel(() => router.back());
            main.scrollTo = (...to) => {
                scrolls.push(to);
            };

            main.scrollTop = 70;
            await _travel(() => history.forward());
            _chai.expect(scrolls).to.deep.equal([[{
                behavior: 'instant',
                left: 0,
                top: 0
            }]]);

            // The user enters an address.
            history.pushState(null, '', '#/user/3');
            globalThis.dispatchEvent(new PopStateEvent('popstate'));
            _chai.expect(scrolls).to.have.lengthOf(2);

            // The page stays when only the query changes.
            history.pushState(null, '', '#/user/3?search=x');
            globalThis.dispatchEvent(new PopStateEvent('popstate'));
            _chai.expect(router.address).to.equal('/user/3?search=x');
            _chai.expect(scrolls).to.have.lengthOf(2);
            router.destroy();
            main.remove();
        }
    });

    _test.it('should restore the scroll position of the window after going back was prevented', async () => {
        const {
                scrollTo
            } = globalThis,
            scrolls = [],
            {
                router
            } = await _visit('/');

        let waitingNavigation;

        try {
            scrollTo(0, 900);
            router.navigate('/user');
            globalThis.scrollTo = to => {
                scrolls.push(to);
            };

            router.onceBefore('navigate', event => {
                waitingNavigation = event.data;
                event.prevent();
            });
            await _travel(() => router.back(), 2);
            _chai.expect(router.path).to.equal('/user');
            _chai.expect(scrolls).to.deep.equal([]);

            {
                const {
                    address,
                    ...config
                } = waitingNavigation;

                await _travel(() => router.navigate(address, config));
            }

            _chai.expect(router.path).to.equal('/');
            _chai.expect(scrolls).to.deep.equal([{
                behavior: 'instant',
                left: 0,
                top: 900
            }]);
            await new Promise(resolve => {
                _later.soon(resolve);
            });
            _chai.expect(history.scrollRestoration).to.equal('auto');
        } finally {
            globalThis.scrollTo = scrollTo;
            history.scrollRestoration = 'auto';
        }

        router.destroy();
    });

    _test.it('should treat repeated slashes at the beginning like a single slash', async () => {
        for (const [
            address,
            path,
            config
        ] of [[
                '/#//',
                '/'
            ], [
                '/#//user',
                '/user'
            ], [
                'http://localhost//',
                '/',
                {
                    base: '/'
                }
            ], [
                'http://localhost//user/',
                '/user',
                {
                    base: '/'
                }
            ]]) {
            const {
                router
            } = await _visit(address, config);

            _chai.expect(router.path, address).to.equal(path);
            _chai.expect(router.page).to.not.equal(null);
            router.destroy();
        }
    });

    _test.it('should restore the scroll position of a page that was opened at a fragment', async () => {
        // It doesn't matter if the page is created again.
        for (const keptPageCount of [
            10,
            0
        ]) {
            const scrollRestorations = [],
                {
                    router
                } = await _visit('http://localhost/', {
                    base: '/',
                    keptPageCount
                });

            router.navigate('/user/1#end');
            scrollTo(0, 900);
            router.navigate('/user/2');
            _chai.expect(scrollY).to.equal(0);
            globalThis.addEventListener('popstate', () => {
                scrollRestorations.push(history.scrollRestoration);
            }, {
                once: true
            });
            await _travel(() => router.back());
            _chai.expect(router.path).to.equal('/user/1');
            _chai.expect(scrollY).to.equal(900);
            // Chrome would go to the fragment.
            _chai.expect(scrollRestorations).to.deep.equal([
                'manual'
            ]);
            await new Promise(resolve => {
                _later.soon(resolve);
            });
            _chai.expect(history.scrollRestoration).to.equal('auto');
            router.destroy();
        }
    });

    _test.it('should not count an entry again when its address is the same', async () => {
        const end = document.createElement('p'),
            goToSameAddress = () => {
                // The browser does this for a link to the current address if it has a fragment.
                history.replaceState(null, '', location.href);
                globalThis.dispatchEvent(new PopStateEvent('popstate'));
            };

        let scrollCount = 0;

        document.body.append(end);
        end.id = 'end';
        end.scrollIntoView = () => {
            scrollCount += 1;
        };

        for (const {
            base,
            home
        } of [{
                base: '/',
                home: 'http://localhost/'
            }, {
                base: null,
                home: 'http://localhost/#/'
            }]) {
            const {
                router,
                text
            } = await _visit(`${home}user/1#end`, {
                base
            });

            goToSameAddress();
            goToSameAddress();
            _chai.expect(history.state.depth).to.equal(0);

            // There is no previous page, so this must not leave the website.
            router.back();
            _chai.expect(location.href).to.equal(`${home}user`);
            router.navigate('/user/1#end');

            {
                const {
                    page
                } = router;

                scrollCount = 0;
                goToSameAddress();
                // With a base, the browser scrolls itself.
                _chai.expect(scrollCount).to.equal(
                    base ?
                        0 :
                        1
                );
                router.navigate('#end');
                _chai.expect(scrollCount).to.equal(
                    base ?
                        1 :
                        2
                );
                _chai.expect(history.state.depth).to.equal(1);
                _chai.expect(router.page).to.equal(page);
                router.navigate('#start');
                _chai.expect(history.state.depth).to.equal(2);
                router.onceBefore('navigate', event => {
                    event.prevent();
                });
                router.navigate('/user/2');
                router.navigate('/user/2');
                router.onceBefore('navigate', event => {
                    event.prevent();
                });
                await _travel(() => router.back(), 2);
                _chai.expect(history.state.depth).to.equal(3);
                _chai.expect(location.href).to.equal(`${home}user/2`);
                router.navigate('/user/3');
                await _settle();
                _chai.expect(text()).to.equal('user 3');
                router.destroy();
            }
        }

        end.remove();
    });

    _test.it('should keep the address of the page when the user goes to another one while the browser returns', async context => {
        const {
                router,
                text
            } = await _visit('/'),
            {
                mock: goMock
            } = context.mock.method(history, 'go', () => {
                // The test moves the browser.
            });

        router.navigate('/user/1');
        router.onceBefore('navigate', event => {
            event.prevent();
        });

        for (const [
            state,
            address
        ] of [[
                {
                    depth: 0
                },
                '#/'
            ], [
                null,
                '#/user/2'
            ]]) {
            history.replaceState(state, '', address);
            router._arrive(state);
        }

        _chai.expect(goMock.callCount()).to.equal(1);
        _chai.expect(text()).to.equal('user 1');
        _chai.expect(location.hash).to.equal('#/user/1');
        _chai.expect(history.state.depth).to.equal(1);
        router.navigate('/user/3');
        await _settle();
        _chai.expect(text()).to.equal('user 3');
        router.destroy();
    });

    _test.it('should follow an address entered by the user', async () => {
        const {
            router,
            text
        } = await _visit('/');

        history.pushState(null, '', '#/user/3');
        globalThis.dispatchEvent(new PopStateEvent('popstate'));
        await _settle();
        _chai.expect(text()).to.equal('user 3');
        await _travel(() => router.back());
        _chai.expect(text()).to.equal('home nobody');
        router.destroy();
    });

    _test.it('should not navigate when the navigate event is prevented', async () => {
        const {
            router
        } = await _visit('/');

        router.before('navigate', event => {
            event.prevent();
        });
        router.navigate('/user');
        _chai.expect(router.path).to.equal('/');
        _chai.expect(location.hash).to.equal('');
        router.destroy();
    });

    _test.it('should return when going back or forward is prevented', async () => {
        const {
                router,
                text
            } = await _visit('/'),
            waitingNavigations = [];

        router.navigate('/user/1');
        router.navigate('/user/2');
        await _travel(() => router.back());

        {
            const {
                    page
                } = router,
                subscription = router.before('navigate', event => {
                    waitingNavigations.push(event.data);
                    event.prevent();
                });

            page.note = 'half written';
            await _travel(() => router.back(), 2);
            _chai.expect(location.hash).to.equal('#/user/1');
            _chai.expect(router.page).to.equal(page);
            await _travel(() => history.forward(), 2);
            _chai.expect(location.hash).to.equal('#/user/1');
            _chai.expect(router.page).to.equal(page);
            _chai.expect(text()).to.equal('user 1 half written');
            _chai.expect(waitingNavigations).to.deep.equal([{
                address: '/',
                delta: -1,
                replace: false
            }, {
                address: '/user/2',
                delta: 1,
                replace: false
            }]);
            subscription.unsubscribe();
        }

        {
            const [{
                address,
                ...config
            }] = waitingNavigations;

            await _travel(() => router.navigate(address, config));
        }

        _chai.expect(text()).to.equal('home nobody');
        _chai.expect(history.state.depth).to.equal(0);
        await _travel(() => history.forward());
        _chai.expect(text()).to.equal('user 1');
        router.destroy();
    });

    _test.it('should return when an address entered by the user is prevented', async () => {
        const {
                router,
                text
            } = await _visit('/'),
            waitingNavigation = {};

        router.onceBefore('navigate', event => {
            Object.assign(waitingNavigation, event.data);
            event.prevent();
        });
        await _travel(() => {
            history.pushState(null, '', '#/user/3');
            globalThis.dispatchEvent(new PopStateEvent('popstate'));
        }, 2);
        _chai.expect(text()).to.equal('home nobody');
        _chai.expect(history.state.depth).to.equal(0);
        await _travel(() => router.navigate(waitingNavigation.address, waitingNavigation));
        _chai.expect(text()).to.equal('user 3');
        _chai.expect(history.state.depth).to.equal(1);
        router.destroy();
    });

    _test.it('should wait until the browser has returned', async () => {
        const {
            router,
            text
        } = await _visit('/');

        router.navigate('/user/1');
        router.navigate('/user/2');

        // Repeat the same navigation before the browser has returned.
        router.onceBefore('navigate', event => {
            event.prevent();
            queueMicrotask(() => {
                router.navigate(event.data.address, event.data);
            });
        });
        await _travel(() => router.back(), 3);
        _chai.expect(text()).to.equal('user 1');
        _chai.expect(history.state.depth).to.equal(1);
        router.navigate('/user/2');

        // Go somewhere else instead
        router.onceBefore('navigate', event => {
            event.prevent();
            router.navigate('/user/3');
        });
        await _travel(() => router.back(), 2);
        _chai.expect(text()).to.equal('user 3');
        _chai.expect(history.state.depth).to.equal(3);
        await _travel(() => router.back());
        _chai.expect(text()).to.equal('user 2');
        router.destroy();
    });

    _test.it('should repeat a navigation that is being prevented', async () => {
        const {
            router,
            text
        } = await _visit('/');

        router.navigate('/user/1');
        router.onceBefore('navigate', event => {
            event.prevent();
            router.navigate(event.data.address, event.data);
        });
        await _travel(() => router.back());
        _chai.expect(text()).to.equal('home nobody');
        _chai.expect(history.state.depth).to.equal(0);
        router.destroy();
    });

    _test.it('should still return when the user goes somewhere else in the meantime', async context => {
        const {
                router
            } = await _visit('/'),
            {
                mock: goMock
            } = context.mock.method(history, 'go', () => {
                // The test moves the browser.
            }),
            {
                mock: {
                    timers
                }
            } = context;

        let navigateCount = 0;

        timers.enable({
            apis: [
                'setTimeout'
            ]
        });

        router.navigate('/user/1');
        router.navigate('/user/2');
        router.navigate('/user/3');
        router.before('navigate', event => {
            navigateCount += 1;
            event.prevent();
        });

        for (const depth of [
            2,
            1,
            2
        ]) {
            router._arrive({
                depth
            });
            timers.tick(50);
        }

        _chai.expect(goMock.callCount()).to.equal(1);
        timers.tick(50);
        router._arrive({
            depth: 3
        });
        _chai.expect(goMock.calls.map(({
            arguments: [
                delta
            ]
        }) => delta)).to.deep.equal([
            1,
            1
        ]);
        _chai.expect(navigateCount).to.equal(1);

        for (const depth of [
            2,
            1
        ]) {
            router._arrive({
                depth
            });
        }

        // This arrives before the task has begun.
        router._arrive({
            depth: 3
        });
        timers.tick(100);
        _chai.expect(goMock.callCount()).to.equal(3);

        for (const depth of [
            2,
            1
        ]) {
            router._arrive({
                depth
            });
        }

        router.destroy();
        timers.tick(100);
        _chai.expect(goMock.callCount()).to.equal(4);
    });

    _test.it('should return when a listener of the navigate event throws an error', async context => {
        const {
                router
            } = await _visit('/'),
            {
                mock: goMock
            } = context.mock.method(history, 'go', () => {
                // The browser stays where it is.
            });

        router.navigate('/user/1');
        router.onceBefore('navigate', () => {
            throw _Error({
                message: 'test'
            });
        });
        _chai.expect(() => {
            router._arrive({
                depth: 0
            });
        }).to.throw('test');
        _chai.expect(goMock.calls[0].arguments).to.deep.equal([
            1
        ]);
        router.destroy();
    });

    _test.it('should not publish the navigate event when the page stays', async () => {
        const {
            router
        } = await _visit('http://localhost/user', {
            base: '/'
        });

        let navigateCount = 0;

        router.before('navigate', event => {
            navigateCount += 1;
            event.prevent();
        });
        // The browser does this for a link to a fragment.
        history.pushState(null, '', '#example');
        globalThis.dispatchEvent(new PopStateEvent('popstate'));
        await _settle();
        _chai.expect(history.state.depth).to.equal(1);
        await _travel(() => router.back());
        _chai.expect(history.state.depth).to.equal(0);
        _chai.expect(navigateCount).to.equal(0);
        router.destroy();
    });

    _test.it('should redirect', async () => {
        const session = {
                isActive: false
            },

            {
                clickOn,
                router,
                text
            } = await _visit('/#/member/12?search=ann', {
                routeByPattern: {
                    ..._routeByPattern,
                    '/login': _namedPage('login'),
                    '/me': {
                        redirectAddress: '/user/7?search=me'
                    },
                    '/member/:id': {
                        redirectAddress: '/user/:id'
                    },
                    '/members': {
                        redirectAddress: '/people'
                    },
                    '/people': {
                        redirectAddress: '/user'
                    },
                    '/secret/:id': {
                        constructorFunction: _namedPage('secret'),
                        redirectAddress: ({
                            id
                        }, {
                            address
                        }) => (
                            session.isActive ?
                                null :
                                `/login?${new URLSearchParams({
                                    id,
                                    next: address
                                })}`
                        )
                    }
                }
            });

        _chai.expect(text()).to.equal('user 12 ann');
        _chai.expect(location.hash).to.equal('#/user/12?search=ann');
        _chai.expect(history.state.depth).to.equal(0);

        router.navigate('/members');
        _chai.expect(router.address).to.equal('/user');
        _chai.expect(location.hash).to.equal('#/user');
        _chai.expect(history.state.depth).to.equal(1);

        router.navigate('/member/a%2Fb#note');
        _chai.expect(router.address).to.equal('/user/a%2Fb');
        _chai.expect(location.hash).to.equal('#/user/a%2Fb#note');

        _chai.expect(clickOn({
            link: {
                href: router.hrefOf('/me?search=you')
            }
        })).to.equal(true);
        _chai.expect(router.address).to.equal('/user/7?search=me');

        router.navigate('/secret/5#a');
        _chai.expect(router.path).to.equal('/login');
        _chai.expect(router.query.get('id')).to.equal('5');
        _chai.expect(router.query.get('next')).to.equal('/secret/5#a');
        session.isActive = true;
        router.navigate(router.query.get('next'), {
            replace: true
        });
        await _settle();
        _chai.expect(text()).to.equal('secret 5');
        router.navigate('/');
        session.isActive = false;
        await _travel(() => router.back());
        _chai.expect(router.path).to.equal('/login');
        _chai.expect(location.hash).to.contain('#/login?id=5');
        _chai.expect(history.state.depth).to.equal(4);
        router.destroy();
    });

    _test.it('should throw an error for too many redirects', async () => {
        const {
            router
        } = await _visit('/', {
            routeByPattern: {
                '/': _namedPage('home'),
                '/a': {
                    redirectAddress: '/b'
                },
                '/b': {
                    redirectAddress: '/a'
                }
            }
        });

        _chai.expect(() => {
            router.navigate('/a');
        }).to.throw('Too many redirects');
        _chai.expect(router.path).to.equal('/');
        router.destroy();
    });

    _test.it('should create an address', async () => {
        const {
            router
        } = await _visit('/');

        _chai.expect(router.createAddress('/user/:id', {
            id: 'a/b'
        })).to.equal('/user/a%2Fb');
        _chai.expect(router.hrefOf(router.createAddress('/user'))).to.equal('#/user');
        router.destroy();
    });

    _test.it('should ignore the case of letters only when it is configured', async () => {
        {
            const {
                router
            } = await _visit('/#/USER/Ann');

            _chai.expect(router.page).to.equal(null);
            router.destroy();
        }

        {
            const {
                router,
                text
            } = await _visit('/#/USER/Ann', {
                ignoreCase: true
            });

            _chai.expect(text()).to.equal('user Ann');
            router.destroy();
        }
    });

    _test.it('should create the href of any address without leaving the website', async () => {
        for (const [
            base,
            prefix
        ] of [[
                null,
                '#'
            ], [
                '/',
                ''
            ], [
                '/garden',
                '/garden'
            ]]) {
            const {
                router
            } = await _visit(`${prefix}/user/4?search=x`, {
                base
            });

            for (const [
                address,
                expectedAddress
            ] of Object.entries({
                    '#end': '/user/4?search=x#end',
                    '/': '/',
                    '/\t/example.com/a': '/example.com/a',
                    '//example.com/a': '/example.com/a',
                    '/\\example.com/a': '/example.com/a',
                    '/a/..//example.com': '/example.com',
                    '/user/5?search=y#end': '/user/5?search=y#end',
                    '?page=2#end': '/user/4?page=2#end',
                    'http://example.com/a': '/a',
                    'javascript:alert(1)': '/alert(1)' // eslint-disable-line no-script-url -- An address can come from anywhere.
                })) {
                const href = router.hrefOf(address);

                _chai.expect(href).to.equal(`${prefix}${expectedAddress}`);
                _chai.expect(new URL(href, 'http://localhost').origin).to.equal('http://localhost');
                router.navigate(address);
                _chai.expect(location.href).to.equal(new URL(href, location.href).href);
                router.navigate('/user/4?search=x');
            }

            router.destroy();
        }
    });

    _test.it('should follow links to its routes', async () => {
        const {
            clickOn,
            router
        } = await _visit('/');

        _chai.expect(router.hrefOf('/user/4')).to.equal('#/user/4');
        _chai.expect(router.hrefOf('?search=x')).to.equal('#/?search=x');
        _chai.expect(clickOn({
            link: {
                href: '#/user/4'
            }
        })).to.equal(true);
        _chai.expect(router.path).to.equal('/user/4');

        for (const options of [{
            ctrlKey: true,
            link: {
                href: '#/user'
            }
        }, {
            link: {
                href: '#/nowhere'
            }
        }, {
            link: {
                href: '/user'
            }
        }, {
            link: {
                href: 'http://example.com/#/user'
            }
        }, {
            link: {
                download: '',
                href: '#/user'
            }
        }, {
            link: {
                href: '#/user',
                target: '_blank'
            }
        }, {
            link: {
                name: 'not a link'
            }
        }]) {
            _chai.expect(clickOn(options)).to.equal(false);
            _chai.expect(router.path).to.equal('/user/4');
        }

        router.destroy();
        clickOn({
            link: {
                href: '#/user'
            }
        });
        _chai.expect(router.address).to.equal('/user/4');
    });

    _test.it('should scroll to a fragment', async () => {
        const fragment = document.createElement('h2'),
            scrolls = [];

        document.body.append(fragment);
        fragment.id = 'größe';
        fragment.tabIndex = -1;
        fragment.scrollIntoView = () => {
            scrolls.push(location.href);
        };

        {
            const {
                clickOn,
                router
            } = await _visit('/#/user#gr%C3%B6%C3%9Fe');

            _chai.expect(router.address).to.equal('/user');
            _chai.expect(scrolls.length).to.equal(1);
            _chai.expect(document.activeElement).to.equal(fragment);
            _chai.expect(clickOn({
                link: {
                    href: '#größe'
                }
            })).to.equal(true);
            _chai.expect(scrolls.length).to.equal(2);
            _chai.expect(router.address).to.equal('/user');

            {
                const {
                    page
                } = router;

                router.navigate('#größe');
                _chai.expect(router.page).to.equal(page);
                _chai.expect(scrolls.length).to.equal(3);
                _chai.expect(clickOn({
                    link: {
                        href: '#50%'
                    }
                })).to.equal(true);
                _chai.expect(scrolls.length).to.equal(3);
            }

            // The user enters an address, first for another page and then for the same page.
            for (const [
                address,
                scrollCount
            ] of [[
                    '#/user/5#größe',
                    4
                ], [
                    '#/user/5',
                    4
                ], [
                    '#/user/5#größe',
                    5
                ]]) {
                history.pushState(null, '', address);
                globalThis.dispatchEvent(new PopStateEvent('popstate'));
                _chai.expect(router.address).to.equal('/user/5');
                _chai.expect(scrolls.length).to.equal(scrollCount);
            }

            router.destroy();
        }

        {
            const {
                clickOn,
                router
            } = await _visit('/garden/user', {
                base: '/garden'
            });

            _chai.expect(clickOn({
                link: {
                    href: '/garden/user/6#größe'
                }
            })).to.equal(true);
            _chai.expect(router.address).to.equal('/user/6');
            _chai.expect(scrolls.at(-1)).to.equal('http://localhost/garden/user/6#gr%C3%B6%C3%9Fe');
            router.destroy();
        }

        fragment.remove();
    });

    _test.it('should use real paths with a base', async () => {
        const {
            clickOn,
            router,
            text
        } = await _visit('/garden/user/5?search=x', {
            base: '/garden/'
        });

        _chai.expect(text()).to.equal('user 5 x');
        _chai.expect(router.hrefOf('/user')).to.equal('/garden/user');
        _chai.expect(router.hrefOf('?search=y')).to.equal('/garden/user/5?search=y');
        _chai.expect(router.hrefOf('6')).to.equal('/garden/user/6');
        router.navigate('/file/a/b.txt');
        _chai.expect(location.pathname).to.equal('/garden/file/a/b.txt');
        _chai.expect(clickOn({
            link: {
                href: '/garden/user/6'
            }
        })).to.equal(true);
        _chai.expect(router.path).to.equal('/user/6');
        _chai.expect(clickOn({
            link: {
                href: '/garden/user/6#end'
            }
        })).to.equal(false);
        _chai.expect(clickOn({
            link: {
                href: '/house/user/6'
            }
        })).to.equal(false);
        _chai.expect(clickOn({
            link: {
                href: '/garden'
            }
        })).to.equal(true);
        _chai.expect(router.path).to.equal('/');
        router.destroy();
        await _settle();
        _chai.expect((await _visit('/house', {
            base: '/garden'
        })).router.path).to.equal('/');
    });
});
