#if LABEL_CHECK
import Capacitor
import Foundation
import FoundationModels

/// A measure for the label check's own build, in no other: asks the phone's own model to PICK among rows the page
/// numbered (routes/dev/scan-check/modelTry.ts). The model never writes a value: its answer is a letter, a row's
/// number or a list of them, under a schema. On the phone only: `SystemLanguageModel.default` is the model on the
/// device, and no other is ever named here. It never logs, and a failure answers its kind only: a message could
/// hold what was asked.
@objc(ModelPicker)
class ModelPicker: CAPPlugin, CAPBridgedPlugin {
    let identifier = "ModelPicker"
    let jsName = "ModelPicker"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise)
    ]

    @objc func available(_ call: CAPPluginCall) {
        let system = ProcessInfo.processInfo.operatingSystemVersion
        let version = "\(system.majorVersion).\(system.minorVersion).\(system.patchVersion)"
        guard #available(iOS 26, *) else {
            call.resolve(["model": false, "system": version])
            return
        }
        Task { @MainActor in call.resolve(["model": Picker.isAvailable, "system": version]) }
    }

    /// `job`: pick, find or join. Answers `choice`, `row` or `rows`, or `failed` with the kind.
    @objc func ask(_ call: CAPPluginCall) {
        guard let job = call.getString("job"), let instruction = call.getString("instruction"),
            let request = call.getString("request")
        else {
            call.resolve(["failed": "failed"])
            return
        }
        guard #available(iOS 26, *) else {
            call.resolve(["failed": "unavailable"])
            return
        }
        Task { @MainActor in
            call.resolve(await Picker.ask(job: job, instruction: instruction, request: request))
        }
    }
}

@available(iOS 26, *)
@MainActor
private enum Picker {
    /// The page gives up after as long; past this the model's work is stopped too.
    private static let limit: Duration = .seconds(5)

    static var isAvailable: Bool {
        if case .available = SystemLanguageModel.default.availability { return true }
        return false
    }

    /// The answer's one property by job, and its name.
    private static func schema(for job: String) throws -> (GenerationSchema, String)? {
        let name: String
        let kind: DynamicGenerationSchema
        switch job {
        case "pick":
            name = "choice"
            kind = DynamicGenerationSchema(name: "Choice", anyOf: ["A", "B", "neither"])
        case "find":
            name = "row"
            kind = DynamicGenerationSchema(type: Int.self)
        case "join":
            name = "rows"
            kind = DynamicGenerationSchema(
                arrayOf: DynamicGenerationSchema(type: Int.self), minimumElements: 1, maximumElements: 8)
        default:
            return nil
        }
        let root = DynamicGenerationSchema(
            name: "Answer", properties: [DynamicGenerationSchema.Property(name: name, schema: kind)])
        return (try GenerationSchema(root: root, dependencies: []), name)
    }

    /// One question, in a session of its own, so none sees another's text.
    static func ask(job: String, instruction: String, request: String) async -> [String: Any] {
        guard isAvailable else { return ["failed": "unavailable"] }
        let asked = Task { () throws -> [String: Any] in
            guard let (schema, name) = try schema(for: job) else { return ["failed": "failed"] }
            let session = LanguageModelSession(model: SystemLanguageModel.default, instructions: instruction)
            let answer = try await session.respond(
                to: request, schema: schema, options: GenerationOptions(sampling: .greedy)
            ).content
            switch job {
            case "pick": return ["choice": try answer.value(String.self, forProperty: name)]
            case "find": return ["row": try answer.value(Int.self, forProperty: name)]
            default: return ["rows": try answer.value([Int].self, forProperty: name)]
            }
        }
        let timer = Task {
            try await Task.sleep(for: limit)
            asked.cancel()
        }
        defer { timer.cancel() }
        do {
            return try await asked.value
        } catch {
            return ["failed": kind(of: error)]
        }
    }

    /// A fixed word for what went wrong. Never the error's message, which could hold the text.
    private static func kind(of error: Error) -> String {
        guard let error = error as? LanguageModelSession.GenerationError else {
            return error is CancellationError ? "timeout" : "failed"
        }
        switch error {
        case .guardrailViolation: return "guardrail"
        case .refusal: return "refusal"
        case .exceededContextWindowSize: return "tooLong"
        case .assetsUnavailable: return "unavailable"
        case .rateLimited: return "rateLimited"
        case .unsupportedLanguageOrLocale: return "language"
        default: return "failed"
        }
    }
}
#endif
