const CACHE_NAME = 'alpha-calc-v1.20';
const assets = [
    './',
    './quick-pension-forecast/index.html',
    './quick-pension-forecast/index.css',
    './quick-pension-forecast/scripts/pension-forecast-ui.js',
    './quick-pension-forecast/scripts/regular-pension.js',
    './quick-pension-forecast/scripts/pension-forecast.js',
    './alpha-pension-forecaster/index.html',
    './alpha-pension-forecaster/style.css',
    './scripts/added-pension.js',
    './data/factors/alpha-added-pension-by-lump-sum-contribution-factors-for-npa-2023-09-15.js',
    './data/factors/alpha-added-pension-by-lump-sum-contribution-factors-for-npa-2019-04-01.js',
    './data/factors/alpha-added-pension-by-lump-sum-contribution-factors-for-npa-2016-03-16.js',
    './data/factors/alpha-added-pension-by-lump-sum-contribution-factors-for-npa-2015-04-01.js',
    './data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2023-09-15.js',
    './data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2019-04-01.js',
    './data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2016-03-16.js',
    './data/factors/alpha-added-pension-by-periodical-contribution-factors-for-npa-2015-04-01.js',
    './data/factors/alpha-added-pension-revaluation-factors-by-years-2023-09-15.js',
    './data/factors/alpha-added-pension-revaluation-factors-by-years-2019-04-01.js',
    './data/factors/alpha-added-pension-revaluation-factors-by-years-2016-03-16.js',
    './data/factors/alpha-added-pension-revaluation-factors-by-years-2015-04-01.js',
    './data/factors/early-payment-reduction-factors-for-npa-2026-01.js',
    './data/inflation/cpi-september.js',
    "./assets/images/logo-48x48.png",
    "./assets/images/logo-72x72.png",
    "./assets/images/logo-96x96.png",
    "./assets/images/logo-144x144.png",
    "./assets/images/logo-192x192.png",
    "./assets/images/logo-512x512.png",
    './manifest.json'
];

// Install service worker
self.addEventListener('install', e => {
    e.waitUntil(
        caches.open(CACHE_NAME).then(cache => {
            return cache.addAll(assets).catch(err => {
                console.error('Cache addAll failed:', err);
            });
        })
    );
    // Force service worker to activate immediately
    self.skipWaiting();
});

// Remove old cache
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames.map((cache) => {
                    if (cache !== CACHE_NAME) {
                        console.log('Deleting old cache:', cache);
                        return caches.delete(cache);
                    }
                })
            );
        })
    );
    // Take control of all clients immediately
    self.clients.claim();
});

self.addEventListener('fetch', e => {
    e.respondWith(
        caches.match(e.request).then(cachedRes => {
            // 1. Create the network request
            const fetchPromise = fetch(e.request).then(networkRes => {
                // Check if we received a valid response to cache
                if (networkRes && networkRes.status === 200 && networkRes.type === 'basic') {
                    const responseToCache = networkRes.clone(); // CLONE IMMEDIATELY

                    caches.open(CACHE_NAME).then(cache => {
                        cache.put(e.request, responseToCache);
                    });
                }
                return networkRes;
            }).catch(err => {
                console.error('Fetch failed:', err);
                // Fallback is handled below
            });

            // 2. Return the cached version if we have it (Stale), 
            // otherwise wait for the network (Revalidate)
            return cachedRes || fetchPromise;
        })
    );
});
