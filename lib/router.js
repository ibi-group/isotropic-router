import _Component from 'isotropic-component';
import _Error from 'isotropic-error';
import _later from 'isotropic-later';
import _make from 'isotropic-make';
import _RouteTable from 'isotropic-route-table';

export default _make('Router', _Component, {
    back () {
        if (this._depth) {
            history.back();
        } else if (this._parentAddress !== this.address) {
            this.navigate(this._parentAddress, {
                replace: true
            });
        }

        return this;
    },
    createAddress (pattern, parameterByName) {
        return this._routeTable.createPath(pattern, parameterByName);
    },
    hrefOf (address) {
        const {
            address: absoluteAddress,
            hash
        } = this._readAddress(
            address,
            // Only a relative address needs the current one. Everything that reads the current one changes along with it.
            address.startsWith('/') ?
                void null :
                this.address
        );

        return `${this._base ?? '#'}${absoluteAddress}${hash}`;
    },
    navigate (address, {
        delta = 0,
        replace = false
    } = {}) {
        this._publish('navigate', {
            address,
            delta,
            replace
        });

        return this;
    },
    _addressOf ({
        hash,
        pathname,
        search
    }) {
        if (this._base === null) {
            return this._isSameDocument({
                pathname,
                search
            }) && hash.startsWith('#/') ?
                hash.slice(1) :
                null;
        }

        return pathname === this._base || pathname.startsWith(`${this._base}/`) ?
            `${pathname.slice(this._base.length) || '/'}${search}${hash}` :
            null;
    },
    // The browser has gone to another entry of its history. Now the router goes there too, or the browser goes back.
    _arrive (state) {
        const isNew = !Number.isInteger(state?.depth),

            depth = isNew ?
                this._countNewEntry() :
                state.depth,

            delta = depth - this._depth;

        if (isNew) {
            history.replaceState({
                depth
            }, '');
        }

        this._keepBrowserEntry(depth);

        if (!delta) {
            if (isNew) {
                this._arriveAgain(depth);
            }

            this._finishReturn();
        } else if (this._isReturning) {
            this._takeOverWindow();
            // The user has used the back button again. If the browser were told to go somewhere for each time, it might never arrive.
            this._returnTask?.cancel();
            this._returnTask = _later(this._router.returnDelay, () => {
                history.go(-delta);
            });
        } else {
            const {
                address
            } = this._locate();

            if (depth === this._expectedDepth || this._keepsPage({
                address,
                depth
            })) {
                this._follow({
                    depth,
                    isNew
                });
            } else {
                this._ask({
                    address,
                    delta,
                    isNew
                });
            }
        }
    },
    // The browser has a new address at the entry of the current page.
    _arriveAgain (depth) {
        if (this._isReturning) {
            history.replaceState({
                depth
            }, '', this.hrefOf(this.address));
            this._keepBrowserEntry(depth);
        } else {
            this._follow({
                depth,
                isNew: true
            });
        }
    },
    _ask ({
        address,
        delta,
        isNew
    }) {
        this._arrival = {
            address,
            delta,
            isNew
        };

        try {
            this.navigate(address, {
                delta
            });
        } finally {
            if (this._arrival) {
                this._arrival = null;
                this._isReturning = true;
                this._takeOverWindow();
                history.go(-delta);
            }
        }
    },
    // The browser adds an entry to its history when the user goes to an address, but it replaces the current entry when the address is still the same.
    _countNewEntry () {
        const {
            depth,
            href
        } = this._browserEntry;

        return href === location.href ?
            depth :
            depth + 1;
    },
    _createPage (path) {
        const {
            constructorFunction,
            parameterByName
        } = this._findRoute(path) ?? {};

        return constructorFunction?.({
            ...parameterByName,
            parent: this
        }) ?? null;
    },
    _destroy (...args) {
        for (const page of this._getPageSet(this._entries)) {
            page.destroy();
        }

        this._returnTask?.cancel();
        Reflect.apply(_Component.prototype._destroy, this, args);
    },
    get _elements () {
        return [
            ...this._outerElements,
            ...this._place?.parentNode.querySelectorAll('*') ?? []
        ];
    },
    _eventNavigate ({
        data
    }) {
        const {
                _arrival: arrival
            } = this,
            {
                address,
                delta
            } = data;

        if (arrival?.address === address && arrival.delta === delta) {
            this._arrival = null;
            this._follow({
                depth: this._depth + delta,
                isNew: arrival.isNew
            });
        } else if (arrival || this._isReturning) {
            // The browser is still at the address of a navigation that was prevented.
            this._waitingNavigation = data;
        } else if (delta) {
            this._expectedDepth = this._depth + delta;
            history.go(delta);
        } else {
            this._goTo(data);
        }
    },
    _findRoute (path) {
        const match = this._routeTable.find(path);

        if (match) {
            const {
                    parameterByName,
                    value: route
                } = match,
                {
                    constructorFunction = typeof route === 'function' ?
                        route :
                        null,
                    parentAddress = '/',
                    redirectAddress = null
                } = route;

            return {
                constructorFunction,
                parameterByName,
                parentAddress,
                redirectAddress
            };
        }

        return null;
    },
    _finishReturn () {
        const {
            _waitingNavigation: navigation
        } = this;

        this._isReturning = false;
        this._returnTask?.cancel();
        this._returnTask = null;
        this._waitingNavigation = null;

        if (navigation) {
            this._eventNavigate({
                data: navigation
            });
        }
    },
    _follow ({
        depth,
        isNew
    }) {
        const {
                [depth]: reachedEntry
            } = this._entries,
            {
                address,
                hash
            } = this._locateDestination(depth),
            {
                page: previousPage
            } = this;

        // The browser takes care of the window, except for a new address and after _takeOverWindow.
        let isManual = history.scrollRestoration === 'manual';

        this._show({
            address,
            depth
        });

        if (this.page !== previousPage && (!this.page || this.page !== reachedEntry?.page)) {
            this._scrollToTop();
        }

        if (!isNew && reachedEntry?.address === address) {
            // Chrome would go to the fragment of the address instead of the previous position.
            this._takeOverWindow();
            isManual = true;
            scrollTo(reachedEntry.windowPosition);
        } else if (this._base === null && hash && (isManual || isNew)) {
            // With a base, the browser goes to a fragment itself.
            this._scrollToFragment(hash);
        }

        if (isManual) {
            // If this were changed right now, the browser would still use the position it has.
            _later.soon(() => {
                history.scrollRestoration = 'auto';
            });
        }
    },
    _followAddress ({
        event,
        wantedAddress
    }) {
        const {
            address,
            hash,
            path
        } = this._readAddress(wantedAddress);

        // With a base, the browser knows what to do with a fragment of the current page.
        if (this._findRoute(path) && !(this._base !== null && hash && address === this.address)) {
            event.preventDefault();
            this.navigate(`${address}${hash}`);
        }
    },
    _followFragment ({
        event,
        link
    }) {
        // Without a base, the browser would replace the address with the fragment.
        if (this._base === null && link.hash && this._isSameDocument(link)) {
            event.preventDefault();
            this._scrollToFragment(link.hash);
        }
    },
    _followLink (event) {
        const link = event.target.closest?.('a[href]');

        if (link && this._isPlainClick(event) && this._staysHere(link)) {
            const wantedAddress = this._addressOf(link);

            if (wantedAddress === null) {
                this._followFragment({
                    event,
                    link
                });
            } else {
                this._followAddress({
                    event,
                    wantedAddress
                });
            }
        }
    },
    _getPageSet (entries) {
        return entries.reduce((pageSet, entry) => {
            if (entry?.page) {
                pageSet.add(entry.page);
            }

            return pageSet;
        }, new Set());
    },
    _goTo ({
        address: wantedAddress,
        replace
    }) {
        const {
                address,
                hash
            } = this._redirect(this._readAddress(wantedAddress, this.address)),
            {
                page: previousPage
            } = this,
            href = `${this.hrefOf(address)}${hash}`,
            isAgain = address === this.address && !hash,
            // The browser does the same with a link to the current address.
            isInstead = isAgain || replace || new URL(href, location.href).href === location.href,

            depth = this._depth + (
                isInstead ?
                    0 :
                    1
            );

        history[
            isInstead ?
                'replaceState' :
                'pushState'
        ]({
            depth
        }, '', href);
        this._keepBrowserEntry(depth);
        this._show({
            address,
            depth,
            isAgain
        });

        if (this.page !== previousPage) {
            this._scrollToTop();
        }

        if (hash) {
            this._scrollToFragment(hash);
        }
    },
    _initialize ({
        base = null,
        ignoreCase = false,
        keptPageCount = this._router.keptPageCount,
        routeByPattern
    }) {
        const {
                state
            } = history,
            depth = Number.isInteger(state?.depth) ?
                state.depth :
                0;

        this._arrival = null;
        this._base = base?.replace(/\/$/v, '') ?? null;
        this._depth = depth;
        this._entries = [];
        this._expectedDepth = null;
        this._isReturning = false;
        this._keptPageCount = keptPageCount;
        this._returnTask = null;
        this._routeByPattern = routeByPattern;
        this._routeTable = _RouteTable({
            ignoreCase,
            routeByPattern
        });
        this._waitingNavigation = null;

        globalThis.addEventListener('popstate', event => {
            this._arrive(event.state);
        }, {
            signal: this._signal
        });
        document.addEventListener('click', event => {
            this._followLink(event);
        }, {
            signal: this._signal
        });
        history.replaceState({
            depth
        }, '');
        this._keepBrowserEntry(depth);
        ({
            address: this.address
        } = this._locateDestination(depth));
        // If the first page were made here, it would look for the router in its context before anybody has got the router.
        this.onceBefore('render', () => {
            if (!this._entries.length) {
                this._show({
                    address: this.address,
                    depth
                });

                if (this._base === null) {
                    this._scrollToFragment(this._locate().hash);
                }
            }
        });
    },
    _isPlainClick ({
        altKey,
        button,
        ctrlKey,
        defaultPrevented,
        metaKey,
        shiftKey
    }) {
        return !(altKey || button || ctrlKey || defaultPrevented || metaKey || shiftKey);
    },
    _isSameDocument ({
        pathname,
        search
    }) {
        return pathname === location.pathname && search === location.search;
    },
    // This isn't the entry of the current page while the browser is returning.
    _keepBrowserEntry (depth) {
        this._browserEntry = {
            depth,
            href: location.href
        };
    },
    _keepScrollPositions () {
        const {
            [this._depth]: entry
        } = this._entries;

        if (entry) {
            entry.windowPosition = {
                behavior: 'instant',
                left: scrollX,
                top: scrollY
            };
            entry.scrollPositionByIndexMap = this._elements.reduce((scrollPositionByIndexMap, {
                scrollLeft,
                scrollTop
            }, index) => {
                if (scrollLeft || scrollTop) {
                    scrollPositionByIndexMap.set(index, {
                        scrollLeft,
                        scrollTop
                    });
                }

                return scrollPositionByIndexMap;
            }, new Map());
        }
    },
    _keepsPage ({
        address,
        depth
    }) {
        return address === this.address && this.page === (this._entries[depth]?.page ?? this.page);
    },
    _locate () {
        return this._readAddress(
            this._base === null ?
                location.hash.slice(1) :
                this._addressOf(location) ?? '/'
        );
    },
    _locateDestination (depth) {
        const {
            address,
            hash,
            isRedirected
        } = this._redirect(this._locate());

        if (isRedirected) {
            history.replaceState({
                depth
            }, '', `${this.hrefOf(address)}${hash}`);
            this._keepBrowserEntry(depth);
        }

        return {
            address,
            hash
        };
    },
    // The browser restores the scroll position of the window itself.
    get _outerElements () {
        const outerElements = [];

        let element = this._place?.parentNode;

        while (element && element !== document.scrollingElement) {
            outerElements.push(element);
            element = element.parentElement;
        }

        return outerElements;
    },
    _pageFor ({
        address,
        isAgain,
        reachedEntry
    }) {
        const {
            path
        } = this._readAddress(address);

        if (isAgain) {
            return this._createPage(path);
        }

        if (reachedEntry?.address === address && !reachedEntry.page?.destroyed) {
            return reachedEntry.page;
        }

        return path === this.path && this.page || this._createPage(path);
    },
    get _parentAddress () {
        const route = this._findRoute(this.path);

        return route ?
            this._readRouteAddress({
                address: route.parentAddress,
                from: this.address,
                parameterByName: route.parameterByName
            }) :
            '/';
    },
    _propertyChains: [
        '_router'
    ],
    _readAddress (address, from = '/') {
        const {
                _router: {
                    placeholderOrigin
                }
            } = this,
            {
                hash,
                pathname,
                search
            } = new URL(
                // Two slashes at the beginning would be the beginning of a host.
                address.startsWith('/') ?
                    `${placeholderOrigin}${address}` :
                    address,
                `${placeholderOrigin}${from}`
            ),
            path = `/${pathname.replaceAll(/^\/+|\/$/gv, '')}`;

        return {
            address: `${path}${search}`,
            hash,
            path,
            search
        };
    },
    // An address can be the pattern of a route that has the same parameters.
    _readRouteAddress ({
        address,
        from,
        parameterByName
    }) {
        if (typeof address === 'function') {
            return address(parameterByName, {
                address: from
            });
        }

        return Object.hasOwn(this._routeByPattern, address) ?
            this.createAddress(address, parameterByName) :
            address;
    },
    _redirect (location, redirectedAddresses = []) {
        const {
                address,
                hash,
                path,
                search
            } = location,
            route = this._findRoute(path),

            redirectAddress = route?.redirectAddress && this._readRouteAddress({
                address: route.redirectAddress,
                from: `${address}${hash}`,
                parameterByName: route.parameterByName
            });

        if (!redirectAddress) {
            return {
                address,
                hash,
                isRedirected: !!redirectedAddresses.length
            };
        }

        redirectedAddresses.push(address);

        if (redirectedAddresses.length > this._router.maximumRedirectCount) {
            throw _Error({
                details: {
                    addresses: redirectedAddresses
                },
                message: 'Too many redirects'
            });
        }

        {
            const nextLocation = this._readAddress(redirectAddress, address);

            // Anything that isn't part of the new address stays the same.
            return this._redirect({
                address: nextLocation.search ?
                    nextLocation.address :
                    `${nextLocation.path}${search}`,
                hash: nextLocation.hash || hash,
                path: nextLocation.path,
                search: nextLocation.search || search
            }, redirectedAddresses);
        }
    },
    _router: {
        keptPageCount: 10,
        maximumRedirectCount: 10,
        placeholderOrigin: 'http://localhost',
        returnDelay: 100
    },
    _scrollBack (scrollPositionByIndexMap) {
        for (const [
            index,
            element
        ] of this._elements.entries()) {
            const {
                scrollLeft = 0,
                scrollTop = 0
            } = scrollPositionByIndexMap.get(index) ?? {};

            if (element.scrollLeft !== scrollLeft || element.scrollTop !== scrollTop) {
                element.scrollTo({
                    behavior: 'instant',
                    left: scrollLeft,
                    top: scrollTop
                });
            }
        }
    },
    _scrollToFragment (hash) {
        let id = hash.slice(1);

        try {
            id = decodeURIComponent(id);
        } catch {
            // Look for it as it is.
        }

        const element = document.getElementById(id);

        element?.scrollIntoView();
        // The keyboard goes on from here too, if the element can have the focus.
        element?.focus({
            preventScroll: true
        });
    },
    _scrollToTop () {
        // Without the behavior, the style of the page could turn this into an animation.
        const options = {
            behavior: 'instant',
            left: 0,
            top: 0
        };

        scrollTo(options);

        for (const element of this._outerElements) {
            element.scrollTo?.(options);
        }
    },
    _show ({
        address,
        depth,
        isAgain = false
    }) {
        this._keepScrollPositions();

        const leftEntries = this._entries.splice(depth),
            {
                _depth: previousDepth
            } = this,
            [
                reachedEntry
            ] = leftEntries,
            page = this._pageFor({
                address,
                isAgain,
                reachedEntry
            });

        this._depth = depth;
        this._expectedDepth = null;
        this._entries[depth] = {
            address,
            page
        };
        this.set({
            address,
            page
        });
        // Without this the page would still be empty when the browser restores its scroll position.
        this.render();

        if (page && page === reachedEntry?.page && depth !== previousDepth) {
            this._scrollBack(reachedEntry.scrollPositionByIndexMap);
        }

        this._sweep(leftEntries);
    },
    _staysHere (link) {
        const {
            target
        } = link;

        return link.origin === location.origin && !link.hasAttribute('download') && (target === '' || target === '_self');
    },
    _sweep (leftEntries) {
        const firstKeptDepth = Math.max(0, this._depth - this._keptPageCount),
            keptPageSet = this._getPageSet(this._entries.slice(firstKeptDepth));

        for (const page of this._getPageSet([
            ...leftEntries,
            ...this._entries.slice(0, firstKeptDepth)
        ]).difference(keptPageSet)) {
            page.destroy();
        }
    },
    // Without this, the browser would scroll the window to the position of the entry of its history that it has gone to. If that entry isn't going to be shown, the browser would also replace its position with the one of this page.
    _takeOverWindow () {
        history.scrollRestoration = 'manual';
    },
    _template () {
        return this._component({
            component: this.page
        });
    }
}, {
    _computed: {
        path () {
            return this._readAddress(this.address).path;
        },
        query () {
            return new URL(`${this._router.placeholderOrigin}${this.address}`).searchParams;
        }
    },
    _context: {
        router () {
            return this;
        }
    },
    _pubsub: {
        navigate: {
            completeFunction: '_eventNavigate'
        }
    },
    _state: {
        address: {
            initFunction: () => '/'
        },
        page: {
            initFunction: () => null
        }
    }
});
