# isotropic-router Changelog

## 0.1.0 - 2026-12-29

Initial release. A client-side router for `isotropic-component` pages.

### What it does

The router is a component that shows the page for the current address. Every page is a component too. `routeByPattern` has a page for each pattern, with the syntax of `isotropic-route-table`.

### Features

- **Normal browser behavior.** Links, the back and forward buttons, reloading, fragments, and opening links in new tabs all work.
- **Pages keep their state.** Going back shows the previous page as it was, including its scroll position. `keptPageCount` is the number of pages to keep.
- **Hash or path addresses.** Hash addresses work with any static file server. With the `base` option, the address is in the path of the URL.
- **Redirects.** The `redirectAddress` of a route leads to another address. It can be a function, for example to show a login page.
- **Preventable navigation.** Every navigation publishes a `navigate` event first, including the back and forward buttons. Preventing it keeps the current page, for example to ask about unsaved changes.
- **Safe links.** `hrefOf()` always returns a link to the same website, even if the address comes from a user.
- **Observable.** `address`, `page`, `path`, and `query` are state, so templates update when they change.
- **Provided as context,** so any component on a page can use the router.
- Ships as native ES modules. There is no CommonJS entry point.
- Recommends `node ^26.15.1` / `npm ^11.21.3`. Uses `URLPattern`, which is available in Chrome 95, Firefox 142, Safari 26, and later versions.

### Dependencies

`isotropic-component`, `isotropic-error`, `isotropic-later`, `isotropic-make`, `isotropic-route-table`.
