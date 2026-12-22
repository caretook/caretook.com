import AuthenticationServices
import Capacitor

/// Apple's sign-in window for the passkey handback (lib/native/passkeySignIn.ts):
/// the handback page opens in it, and its way back comes only to this app. For
/// an https address that is our own https address, which iOS gives only the app
/// tied to the domain (App.entitlements' `webcredentials`); a URL scheme, which
/// any app can claim, serves only a dev server's http page.
@objc(PasskeySession)
class PasskeySession: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding {
    let identifier = "PasskeySession"
    let jsName = "PasskeySession"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise)
    ]

    /// The window that is open. Main thread only.
    private var current: ASWebAuthenticationSession?
    /// The call `current` answers. Main thread only.
    private var waiting: CAPPluginCall?

    /// The https way back starts at iOS 17.4.
    @objc func available(_ call: CAPPluginCall) {
        if #available(iOS 17.4, *) {
            call.resolve(["available": true])
        } else {
            call.resolve(["available": false])
        }
    }

    /// Opens `url`; resolves with the way back's address, or `cancelled` when the person closed the window.
    @objc func start(_ call: CAPPluginCall) {
        guard #available(iOS 17.4, *) else {
            call.unavailable("Needs iOS 17.4")
            return
        }
        guard let url = call.getString("url").flatMap({ URL(string: $0) }), let host = url.host else {
            call.reject("Must provide a valid URL to open")
            return
        }
        let callback: ASWebAuthenticationSession.Callback = url.scheme == "https"
            ? .https(host: host, path: "/native/return")
            : .customScheme("com.caretook.app")
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            // One window at a time: a second start ends the first, which answers `cancelled`.
            // iOS needn't tell the first of our own `cancel()`, so it is answered here.
            self.current?.cancel()
            self.waiting?.resolve(["cancelled": true])
            self.current = nil
            self.waiting = nil
            var opened: ASWebAuthenticationSession?
            let session = ASWebAuthenticationSession(url: url, callback: callback) { [weak self] back, error in
                DispatchQueue.main.async {
                    // Freed whichever way this ends: the session holds this handler, which holds `opened`.
                    let mine = opened
                    opened = nil
                    // A second start has answered this one already.
                    guard let self, let mine, self.current === mine else { return }
                    self.current = nil
                    self.waiting = nil
                    if let back {
                        call.resolve(["url": back.absoluteString])
                        return
                    }
                    // iOS says `canceledLogin` too when this app isn't tied to the address's domain,
                    // but then gives a reason, which a person's own cancel has none of.
                    let reason = (error as NSError?)?.userInfo[NSLocalizedFailureReasonErrorKey] as? String
                    if reason == nil, (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
                        call.resolve(["cancelled": true])
                    } else {
                        call.reject("The sign-in window failed: \(reason ?? "no reason given")", nil, error)
                    }
                }
            }
            opened = session
            session.presentationContextProvider = self
            // Its own cookies: the app's session is never Safari's.
            session.prefersEphemeralWebBrowserSession = true
            self.current = session
            self.waiting = call
            if !session.start() {
                self.current = nil
                self.waiting = nil
                opened = nil
                call.reject("The sign-in window couldn't open")
            }
        }
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }
}
