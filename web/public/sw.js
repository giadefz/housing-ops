// Only for notifications: it keeps no copy of the app, so a new version shows at once.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) =>
	event.waitUntil(self.clients.claim()),
);

self.addEventListener("push", (event) => {
	const { title, body, tag } = event.data.json();
	event.waitUntil(
		self.registration.showNotification(title, {
			body,
			tag,
			icon: "icon-192.png",
		}),
	);
});

self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	event.waitUntil(
		self.clients
			.matchAll({ type: "window" })
			.then(([open]) =>
				open ? open.focus() : self.clients.openWindow("./"),
			),
	);
});
