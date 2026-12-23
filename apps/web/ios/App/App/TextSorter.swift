import Foundation
import FoundationModels

/// Sorts text into the fields it is asked for with the phone's own model. On the phone only: the framework also
/// offers a model in the cloud, which must never be used here. It never logs, and a failure is its kind.
@available(iOS 26, *)
@MainActor
enum TextSorter {
    struct Failure: Error {
        let kind: String
    }

    /// The page gives up after as long; past this the model's work is stopped too.
    private static let limit: Duration = .seconds(4)
    /// Made and warmed as a scan starts; each sort has a session of its own, so none sees another's text.
    private static var warmed: LanguageModelSession?

    static var isAvailable: Bool {
        if case .available = SystemLanguageModel.default.availability { return true }
        return false
    }

    static func warm() {
        guard isAvailable else { return }
        let session = newSession()
        session.prewarm()
        warmed = session
    }

    private static func newSession() -> LanguageModelSession {
        LanguageModelSession(model: .default) {
            """
            You sort text read from a printed label into fields. \
            Copy words and numbers exactly as they are in the text. Never correct, complete or guess. \
            Leave a field out when the text doesn't have it.
            """
        }
    }

    static func sort(_ text: String, into fields: [(key: String, hint: String)]) async -> Result<[String: String], Failure> {
        guard isAvailable else { return .failure(Failure(kind: "unavailable")) }
        let session = warmed ?? newSession()
        warmed = nil
        let asked = Task { () throws -> [String: String] in
            let root = DynamicGenerationSchema(
                name: "Label",
                properties: fields.map {
                    DynamicGenerationSchema.Property(
                        name: $0.key, description: $0.hint, schema: DynamicGenerationSchema(type: String.self),
                        isOptional: true)
                })
            let answer = try await session.respond(
                to: "The label's text:\n\(text)",
                schema: GenerationSchema(root: root, dependencies: []),
                options: GenerationOptions(sampling: .greedy)
            ).content
            var values: [String: String] = [:]
            for (key, _) in fields {
                if let value = try? answer.value(String?.self, forProperty: key) { values[key] = value }
            }
            return values
        }
        let timer = Task {
            try await Task.sleep(for: limit)
            asked.cancel()
        }
        defer { timer.cancel() }
        do {
            return .success(try await asked.value)
        } catch {
            return .failure(Failure(kind: kind(of: error)))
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
