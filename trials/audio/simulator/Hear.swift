import Foundation

// Hears sound files with the trial's own Listener inside an iOS 26 simulator, where dictation does run (the newer
// transcriber doesn't). Started by hear.sh. The spec is JSON: {"script": path, "clips": [{"id", "path", "line"?}],
// "tries": [{"id", "route", "plain"?, "names"?, "map"?}]}; `map` turns a respelled hint heard back into its name.
// Files are read where they are; nothing is copied into the simulator.

struct Clip: Codable { var id: String; var path: String; var line: Int? }
struct Try: Codable { var id: String; var route: Route; var plain: Bool?; var names: [String]?; var map: [String: String]? }
struct Spec: Codable { var script: String; var clips: [Clip]; var tries: [Try]; }
struct Out: Codable {
    var clip: String; var line: Int?; var attempt: String; var raw: String?; var heard: String?; var failure: String?
    var milliseconds: Int; var detail: String; var count: NameCount?; var sureness: [Sureness]?
}

@main struct Runner {
    static func main() async throws {
        setvbuf(stdout, nil, _IONBF, 0)
        let args = CommandLine.arguments
        let spec = try JSONDecoder().decode(Spec.self, from: Data(contentsOf: URL(fileURLWithPath: args[1])))
        let script = try JSONDecoder().decode(Script.self, from: Data(contentsOf: URL(fileURLWithPath: spec.script)))
        let english = script.english
        try await Listener.install(.english, .hints)
        print("installed")
        var out: [Out] = []
        for t in spec.tries {
            let names = t.names ?? (english.taughtMedicines + english.taughtOthers)
            for c in spec.clips {
                let h = await Listener.listen(file: URL(fileURLWithPath: c.path), language: .english,
                    way: t.plain == true ? .plain : .hints, names: names, route: t.route, confidence: true)
                var text = h.text
                for (from, to) in t.map ?? [:] {
                    text = text?.replacingOccurrences(of: from, with: to, options: .caseInsensitive)
                }
                let line = english.lines.first { $0.line == c.line }
                let count = line.flatMap { l in text.map {
                    countNames(line: l, heard: $0, taught: english.taughtMedicines, otherKnown: english.controls + english.lookAlikes) } }
                out.append(Out(clip: c.id, line: c.line, attempt: t.id, raw: h.text, heard: text, failure: h.failure,
                    milliseconds: h.milliseconds, detail: h.detail, count: count, sureness: h.sureness))
            }
            print("done", t.id)
            try JSONEncoder().encode(out).write(to: URL(fileURLWithPath: args[2]), options: .atomic)
        }
    }
}
