#if LABEL_CHECK && IMAGE_MODEL
import Capacitor
import CoreGraphics
import CryptoKit
import Foundation
import FoundationModels
import ImageIO
import UIKit

/// A try for the label check's own build, in no other, and only where it is built against the iOS 27 kit
/// (IMAGE_MODEL: this Mac's Xcode has no image call, so GitHub builds it; ops/native-apps.md): hands each display
/// photo the person kept (DisplayTry.swift), as it was cut, to the phone's own model, asking for each reading by
/// its name in a fixed form, several times. `SystemLanguageModel.default` is the model on the device, and no
/// other is ever named here. What it said is written beside the photos, in their folder that stays out of
/// backups, for the Mac to fetch and score (scripts/scan-check/displayModel.mjs). It never logs.
@objc(DisplayModel)
class DisplayModel: CAPPlugin, CAPBridgedPlugin {
    let identifier = "DisplayModel"
    let jsName = "DisplayModel"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "awake", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "waiting", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readOne", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "askPhoto", returnType: CAPPluginReturnPromise)
    ]

    private static func isId(_ id: String) -> Bool {
        id.range(of: "^[0-9a-f-]{36}$", options: .regularExpression) != nil
    }

    /// Asks the model the page's `question` about the page's `picture` (a JPEG, base64), and answers `text` and
    /// `seconds`, or `failed`. Nothing is written: the photo lives only in the page, and goes when it closes.
    @objc func askPhoto(_ call: CAPPluginCall) {
        guard #available(iOS 27, *) else { return call.resolve(["failed": "unavailable"]) }
        guard let question = call.getString("question"), !question.isEmpty, question.count <= 500,
            let sent = call.getString("picture"), let data = Data(base64Encoded: sent),
            let source = CGImageSourceCreateWithData(data as CFData, nil),
            let picture = CGImageSourceCreateImageAtIndex(source, 0, nil)
        else { return call.resolve(["failed": "photo"]) }
        Task { @MainActor in call.resolve(await Eyes.ask(picture, question, as: Eyes.looker)) }
    }

    private static func runs(_ call: CAPPluginCall) -> Int { min(max(call.getInt("runs") ?? 3, 1), 5) }

    /// Keeps the screen on while `on` (a long read: a phone that sleeps stops it), and lets it sleep again.
    @objc func awake(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        Task { @MainActor in
            UIApplication.shared.isIdleTimerDisabled = on
            call.resolve()
        }
    }

    /// The kept photos in the page's `folder`: how many (`photos`), and the ids of those still to ask
    /// (`waiting`). One already answered by the same questions with no broken answer is not asked again,
    /// whichever build asked: a read goes on where it stopped.
    @objc func waiting(_ call: CAPPluginCall) {
        // The same folder as the photos, confirmed out of the phone's backups before anything is read.
        guard let name = call.getString("folder"), let folder = DisplayTry.guarded(name) else {
            return call.resolve(["failed": "backup"])
        }
        guard #available(iOS 27, *) else { return call.resolve(["failed": "unavailable"]) }
        let runs = Self.runs(call)
        Task { @MainActor in
            guard Eyes.isAvailable else { return call.resolve(["failed": "unavailable"]) }
            let all = Eyes.photos(in: folder)
            let waiting = all.filter { !Eyes.answered($0, in: folder, runs: runs) }.map { $0.id }
            call.resolve(["photos": all.count, "waiting": waiting])
        }
    }

    /// Asks the model about the kept photo `id` in the page's `folder`, `runs` times each question, with the
    /// fixed form of the photo's kind of device, and writes what it said, as it came, in `<id>.model.json`
    /// beside the photo: the Mac fetches and scores them. The page gets counts only.
    @objc func readOne(_ call: CAPPluginCall) {
        guard let name = call.getString("folder"), let folder = DisplayTry.guarded(name) else {
            return call.resolve(["failed": "backup"])
        }
        guard #available(iOS 27, *) else { return call.resolve(["failed": "unavailable"]) }
        let id = call.getString("id") ?? ""
        let runs = Self.runs(call)
        let system = ProcessInfo.processInfo.operatingSystemVersion
        let version = "\(system.majorVersion).\(system.minorVersion).\(system.patchVersion)"
        Task { @MainActor in
            guard Eyes.isAvailable else { return call.resolve(["failed": "unavailable"]) }
            guard Self.isId(id), let photo = Eyes.photos(in: folder).first(where: { $0.id == id }),
                let source = CGImageSourceCreateWithURL(
                    folder.appendingPathComponent("\(id).jpg") as CFURL, nil),
                let picture = CGImageSourceCreateImageAtIndex(source, 0, nil)
            else { return call.resolve(["failed": "photo"]) }
            let began = Date()
            // First, with no hint of what it is: which kind of device?
            let kinds = await Eyes.several(runs, picture, Eyes.whichKind, as: Eyes.looker)
            let said = await Eyes.several(runs, picture, photo.form, as: Eyes.reader)
            // Then the plain list with no names asked: the Mac's own rules say which number is which, so
            // they change without a new build (scripts/scan-check/displayModel.mjs).
            let listed = await Eyes.several(runs, picture, Eyes.plainList, as: Eyes.reader)
            // And each row with what is printed beside it, so a label names a number before any rule does.
            let rows = await Eyes.several(runs, picture, Eyes.labelledRows, as: Eyes.reader)
            let all = kinds + said + listed + rows
            let record: [String: Any] = [
                "kind": Eyes.fileKind, "device": photo.device, "system": version, "asks": Eyes.mark(photo.form),
                "runs": said, "kindRuns": kinds, "listRuns": listed, "rowRuns": rows
            ]
            let file = folder.appendingPathComponent("\(id).model.json")
            var written = false
            if let data = try? JSONSerialization.data(withJSONObject: record) {
                written = (try? data.write(
                    to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])) != nil
            }
            call.resolve([
                "answers": all.filter { $0["text"] is String }.count,
                "failures": all.filter { !($0["text"] is String) }.count,
                // An answer that broke off (the phone locked, a time limit), not one the model refused.
                "broken": all.filter { !Eyes.stands($0) }.count,
                "unwritten": !written,
                "seconds": Date().timeIntervalSince(began)
            ])
        }
    }
}

@available(iOS 27, *)
@MainActor
private enum Eyes {
    /// One answer's time limit: a picture takes the model far longer than a line of text.
    private static let limit: Duration = .seconds(90)

    static let fileKind = "caretook-display-model"

    struct Photo {
        let id: String
        let device: String
        let form: String
    }

    /// Every kept photo of the folder that has its note, a known kind of device and its picture, by name.
    static func photos(in folder: URL) -> [Photo] {
        let files = FileManager.default
        let names = ((try? files.contentsOfDirectory(atPath: folder.path)) ?? []).sorted()
        var found: [Photo] = []
        for name in names where name.hasSuffix(".json") && !name.hasSuffix(".model.json") {
            let id = String(name.dropLast(5))
            guard id.range(of: "^[0-9a-f-]{36}$", options: .regularExpression) != nil,
                let noted = try? Data(contentsOf: folder.appendingPathComponent(name)),
                let note = try? JSONSerialization.jsonObject(with: noted) as? [String: Any],
                let device = note["device"] as? String,
                let form = forms[device],
                files.fileExists(atPath: folder.appendingPathComponent("\(id).jpg").path)
            else { continue }
            found.append(Photo(id: id, device: device, form: form))
        }
        return found
    }

    /// A short mark of the questions a photo of this form is asked: answers under another mark are asked again.
    static func mark(_ form: String) -> String {
        let asked = [looker, whichKind, reader, form, plainList, labelledRows].joined(separator: "\n")
        return String(SHA256.hash(data: Data(asked.utf8)).map { String(format: "%02x", $0) }.joined().prefix(16))
    }

    /// Whether an answer stands: the model's text, or its own refusal (asked again, it refuses again). Anything
    /// else broke off, and its photo is read again.
    static func stands(_ answer: [String: Any]) -> Bool {
        if answer["text"] is String { return true }
        return (answer["failed"] as? String)?.contains("sensitive or unsafe") == true
    }

    /// Whether the photo's answers are all there: every question `runs` times, each answer standing, by the
    /// same questions (answers written before the mark was kept were asked these questions).
    static func answered(_ photo: Photo, in folder: URL, runs: Int) -> Bool {
        guard let data = try? Data(contentsOf: folder.appendingPathComponent("\(photo.id).model.json")),
            let said = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
            said["kind"] as? String == fileKind
        else { return false }
        if let asks = said["asks"] as? String, asks != mark(photo.form) { return false }
        for key in ["kindRuns", "runs", "listRuns", "rowRuns"] {
            guard let got = said[key] as? [[String: Any]], got.count >= runs, got.allSatisfy({ stands($0) }) else {
                return false
            }
        }
        return true
    }

    static func several(_ runs: Int, _ picture: CGImage, _ question: String, as role: String) async
        -> [[String: Any]]
    {
        var said: [[String: Any]] = []
        for _ in 0..<runs { said.append(await ask(picture, question, as: role)) }
        return said
    }

    static var isAvailable: Bool {
        if case .available = SystemLanguageModel.default.availability { return true }
        return false
    }

    /// What each kind of device is asked: one line back, each reading by its name, a number or `none`.
    static let forms: [String: String] = [
        "cuff": form("SYS=<number or none> DIA=<number or none> PULSE=<number or none>",
            "SYS is the upper (systolic) pressure, DIA the lower (diastolic) pressure, PULSE the heart rate"),
        "oximeter": form("SPO2=<number or none> PULSE=<number or none>",
            "SPO2 is the oxygen saturation in percent, PULSE the heart rate"),
        "thermometer": form("TEMP=<number or none> UNIT=<C or F or none>",
            "TEMP is the temperature with its decimal point as shown"),
        "scale": form("WEIGHT=<number or none> UNIT=<lb or kg or none>",
            "WEIGHT is the weight with its decimal point as shown"),
        "glucose": form("GLUCOSE=<number or none> UNIT=<mg/dL or mmol/L or none>",
            "GLUCOSE is the blood glucose reading with its decimal point as shown")
    ]

    private static func form(_ line: String, _ names: String) -> String {
        "This is a photo of a home health device's screen. Read the digits it shows. Answer with exactly one "
            + "line in this form and nothing else: \(line) . \(names). Give each number exactly as its digits "
            + "show it. Write none for anything the screen does not show or you cannot read; never guess. "
            + "Ignore a clock, a date or a memory number."
    }

    static let reader = "You read the digits on the screen of a home health device from a photo of it."
    static let looker = "You answer a question about a photo, briefly, from what the photo shows."
    /// No name is asked and no kind of device told: only what stands on the screen, a number a line.
    static let plainList =
        "List every number on the display in this photo, top to bottom, left to right. Write one number per "
        + "line, each exactly as its digits show it, with its decimal point where one shows, and nothing else. "
        + "If you cannot read a number, write a question mark on its line; never guess."
    /// A row a line, with whatever is printed beside the number: the Mac's rules read the label first.
    static let labelledRows =
        "List what the display in this photo shows, row by row, top to bottom. Write one row per line: the "
        + "number exactly as its digits show it, with its decimal point where one shows, then a space and the "
        + "word, unit or mark printed beside it, if there is one (for example SYS, DIA, PUL, %SpO2, /min, "
        + "mmHg, M, lb, kg, a degree mark with F or C, mg/dL). Write a time or a date as it shows. "
        + "If the photo cuts a row off, write only: cut off. Write nothing else; never guess a digit."
    static let whichKind =
        "Which kind of device is in this photo? Answer with exactly one of these and nothing else: "
        + "cuff, oximeter, thermometer, scale, glucose meter, bedside monitor, other, can't tell. "
        + "(cuff means a blood pressure monitor; oximeter a fingertip pulse oximeter.)"

    static func ask(_ picture: CGImage, _ question: String, as role: String = reader) async -> [String: Any] {
        guard isAvailable else { return ["failed": "unavailable"] }
        let started = ContinuousClock.now
        let asking = Task { () throws -> String in
            let session = LanguageModelSession(
                model: SystemLanguageModel.default,
                instructions: role)
            let response = try await session.respond {
                question
                Attachment(picture)
            }
            return response.content
        }
        let timer = Task {
            try await Task.sleep(for: limit)
            asking.cancel()
        }
        defer { timer.cancel() }
        let seconds: () -> Double = {
            let took = ContinuousClock.now - started
            return Double(took.components.seconds) + Double(took.components.attoseconds) / 1e18
        }
        do {
            return ["text": String(try await asking.value.prefix(600)), "seconds": seconds()]
        } catch {
            return ["failed": kind(of: error), "seconds": seconds()]
        }
    }

    /// What went wrong, as the phone names it, for the screen alone (this first look is to see what happens).
    private static func kind(of error: Error) -> String {
        if error is CancellationError { return "timeout" }
        return String(String(describing: error).prefix(240))
    }
}
#endif
