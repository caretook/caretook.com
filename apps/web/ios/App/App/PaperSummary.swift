#if LABEL_CHECK
import Capacitor
import Foundation
import FoundationModels

/// A measure for the label check's own build, in no other (B-3474): can the phone's own model summarize a paper?
/// Made-up papers (never a real one) are copied in from the Mac as text, `<id>.txt`, with the questions to ask
/// of each, `asks.json`; the page (routes/dev/scan-check/paperSummaryRun.ts) asks them one at a time and gives
/// the answers back to be written beside the paper, `<id>.summary.json`, for the Mac to fetch
/// (scripts/scan-check/paperSummaries.mjs). On the phone only: `SystemLanguageModel.default` is the model on the
/// device, and no other is ever named here. Everything stays in a folder the phone has confirmed is out of its
/// backups (DisplayTry.guarded). It never logs, and a failure answers its kind only.
@objc(PaperSummary)
class PaperSummary: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PaperSummary"
    let jsName = "PaperSummary"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "papers", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "paper", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keep", returnType: CAPPluginReturnPromise)
    ]

    private let work = DispatchQueue(label: "paper-summary", qos: .userInitiated)

    private static func isId(_ id: String) -> Bool {
        id.range(of: "^[A-Za-z0-9-]{1,64}$", options: .regularExpression) != nil
    }

    private static func json(_ file: URL) -> [String: Any]? {
        guard let data = try? Data(contentsOf: file) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    /// The papers in the page's `folder` (made here if need be, so that it is the app's own): their ids
    /// (`papers`), the mark of the asks each one's kept answers were made by (`kept`), and the questions the Mac
    /// sent (`asks`, absent until it has). Also whether the phone's model can be asked (`ready`, else why not, a
    /// fixed word) and the phone's own name and system (`phone`). `failed`: `backup` when the phone doesn't confirm the folder stays out
    /// of its backups.
    @objc func papers(_ call: CAPPluginCall) {
        let name = call.getString("folder") ?? ""
        work.async {
            guard let folder = DisplayTry.guarded(name) else { return call.resolve(["failed": "backup"]) }
            let names = ((try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []).sorted()
            var ids: [String] = []
            var kept: [String: String] = [:]
            for name in names where name.hasSuffix(".txt") {
                let id = String(name.dropLast(4))
                guard Self.isId(id) else { continue }
                ids.append(id)
                let said = Self.json(folder.appendingPathComponent("\(id).summary.json"))
                if let mark = said?["asks"] as? String { kept[id] = mark }
            }
            var ready = "oldSystem"
            if #available(iOS 26, *) { ready = Summarizer.ready() }
            var answer: [String: Any] = [
                "papers": ids, "kept": kept, "ready": ready,
                "phone": ["model": SheetScan.model(), "system": ProcessInfo.processInfo.operatingSystemVersionString]
            ]
            if let asks = Self.json(folder.appendingPathComponent("asks.json")) { answer["asks"] = asks }
            call.resolve(answer)
        }
    }

    /// One paper's text.
    @objc func paper(_ call: CAPPluginCall) {
        let name = call.getString("folder") ?? ""
        let id = call.getString("id") ?? ""
        work.async {
            guard let folder = DisplayTry.guarded(name) else { return call.resolve(["failed": "backup"]) }
            guard Self.isId(id),
                let text = try? String(contentsOf: folder.appendingPathComponent("\(id).txt"), encoding: .utf8)
            else { return call.resolve(["failed": "paper"]) }
            call.resolve(["text": text])
        }
    }

    /// One question of the model, in a session of its own: `text`, or `failed` with the kind.
    @objc func ask(_ call: CAPPluginCall) {
        guard let instruction = call.getString("instruction"), let request = call.getString("request") else {
            call.resolve(["failed": "failed"])
            return
        }
        guard #available(iOS 26, *) else {
            call.resolve(["failed": "unavailable"])
            return
        }
        Task { @MainActor in
            call.resolve(await Summarizer.ask(instruction: instruction, request: request))
        }
    }

    /// Writes what the page was told of the paper `id` (`said`) beside it, as `<id>.summary.json`.
    @objc func keep(_ call: CAPPluginCall) {
        let name = call.getString("folder") ?? ""
        let id = call.getString("id") ?? ""
        let said = call.getObject("said") ?? [:]
        work.async {
            guard let folder = DisplayTry.guarded(name) else { return call.resolve(["failed": "backup"]) }
            guard Self.isId(id), let data = try? JSONSerialization.data(withJSONObject: said)
            else { return call.resolve(["failed": "name"]) }
            do {
                try data.write(
                    to: folder.appendingPathComponent("\(id).summary.json"),
                    options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                call.resolve(["ok": true])
            } catch {
                call.resolve(["failed": "write"])
            }
        }
    }
}

@available(iOS 26, *)
@MainActor
private enum Summarizer {
    /// The page gives up after as long; past this the model's work is stopped too.
    private static let limit: Duration = .seconds(180)

    /// `ready`, or why the phone's model can't be asked.
    nonisolated static func ready() -> String {
        switch SystemLanguageModel.default.availability {
        case .available: return "ready"
        case .unavailable(.appleIntelligenceNotEnabled): return "modelOff"
        case .unavailable(.modelNotReady): return "modelNotReady"
        case .unavailable(.deviceNotEligible): return "modelNotSupported"
        case .unavailable: return "unavailable"
        }
    }

    static func ask(instruction: String, request: String) async -> [String: Any] {
        guard case .available = SystemLanguageModel.default.availability else { return ["failed": "unavailable"] }
        let asked = Task { () throws -> [String: Any] in
            let session = LanguageModelSession(model: SystemLanguageModel.default, instructions: instruction)
            let answer = try await session.respond(to: request, options: GenerationOptions(sampling: .greedy))
            return ["text": answer.content]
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
