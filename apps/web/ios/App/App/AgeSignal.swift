import Capacitor
import DeclaredAgeRange

/// The person's age group, as this iPhone's Apple Account shares it (lib/native/ageSignal.ts): Apple's own
/// question, asked with the one limit the app has, 13. It answers with bounds or a word, and never decides,
/// keeps, rejects or logs: the web part does the rest.
@objc(AgeSignal)
class AgeSignal: CAPPlugin, CAPBridgedPlugin {
    let identifier = "AgeSignal"
    let jsName = "AgeSignal"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "canAsk", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise)
    ]

    /// The label check and the Caretook try (scripts/build/native.mjs), signed without the right to ask: there
    /// Apple's question never answers, not even with an error. Named one by one, so the store's app always asks.
    private static let withoutTheRight = ["com.caretook.app.scancheck", "com.caretook.app.scantry"]

    /// `can`: Apple's question starts at iOS 26, and is documented for real phones only.
    @objc func canAsk(_ call: CAPPluginCall) {
        #if targetEnvironment(simulator)
        call.resolve(["can": false])
        #else
        if #available(iOS 26.0, *), !Self.withoutTheRight.contains(Bundle.main.bundleIdentifier ?? "") {
            call.resolve(["can": true])
        } else {
            call.resolve(["can": false])
        }
        #endif
    }

    /// `lower` and `upper` (each only where Apple gives one), `declined`, or `failed`, with `why`:
    /// what broke, nothing of the person.
    @objc func ask(_ call: CAPPluginCall) {
        guard #available(iOS 26.0, *) else {
            call.resolve(["failed": true, "why": "before iOS 26"])
            return
        }
        Task { @MainActor [weak self] in
            guard let screen = self?.bridge?.viewController else {
                call.resolve(["failed": true, "why": "no screen"])
                return
            }
            do {
                switch try await AgeRangeService.shared.requestAgeRange(ageGates: 13, in: screen) {
                case .sharing(let range):
                    var bounds: [String: Any] = [:]
                    if let lower = range.lowerBound { bounds["lower"] = lower }
                    if let upper = range.upperBound { bounds["upper"] = upper }
                    call.resolve(bounds)
                case .declinedSharing:
                    call.resolve(["declined": true])
                @unknown default:
                    call.resolve(["failed": true, "why": "unknown answer"])
                }
            } catch AgeRangeService.Error.notAvailable {
                // A no as well, by Apple's page on it: "You receive this error when the system prompts a person and
                // they decide not to share their age range with your app."
                call.resolve(["declined": true])
            } catch {
                let broke = error as NSError
                call.resolve(["failed": true, "why": "\(broke.domain) \(broke.code)"])
            }
        }
    }
}
