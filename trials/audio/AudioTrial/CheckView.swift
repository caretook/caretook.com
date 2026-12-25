import AVFoundation
import Speech
import SwiftUI

/// Tries every part on this phone before anyone is asked to read. A failure shows its kind and stops nothing else.
struct CheckView: View {
    @Environment(Store.self) private var store
    @Environment(Recorder.self) private var recorder
    @State private var doing: String?

    private static let clips: [(name: String, language: Language)] = [
        ("english-1", .english), ("english-2", .english), ("spanish-1", .spanish),
    ]
    /// Made up; the one line a person may read to the check.
    private static let spoken = "Refill the metformin and the lisinopril."
    /// Made up, and nothing like the visit's own words.
    private static let sampleVisit = """
    The rash looks better today. Use the hydrocortisone cream twice a day now instead of once. \
    Keep the arm dry when you shower. Come back on Monday the ninth of March at three.
    """

    var body: some View {
        List {
            Section {
                BigButton(title: doing == nil ? (store.results.check.isEmpty ? "Check" : "Check again") : "Checking…") {
                    Task { await check() }
                }
                .disabled(doing != nil)
                if let doing { HStack { ProgressView(); Text(doing) } }
            } footer: {
                Text("Stay on Wi-Fi with the app open: Apple's speech files may download. Say yes when asked for the microphone and speech.")
            }
            if !store.results.check.isEmpty {
                Section("What the phone can do") {
                    ForEach(store.results.check, id: \.self) { line in
                        HStack(alignment: .top) {
                            Image(systemName: line.ok ? "checkmark.circle.fill" : "xmark.circle.fill")
                                .foregroundStyle(line.ok ? .green : .red)
                            VStack(alignment: .leading) {
                                Text(line.what)
                                Text(line.detail).font(.footnote).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }
            if !store.results.check.isEmpty {
                Section {
                    Text(Self.spoken).font(.title3.bold())
                    Button(recorder.line == nil ? "Record that line in your own voice" : "Stop and try it") {
                        Task { await speak() }
                    }
                    .frame(minHeight: 44)
                    .disabled(doing != nil)
                } header: {
                    Text("If you like")
                } footer: {
                    Text("The clips above are in the Mac's voice. This tries a person's. The recording is deleted as soon as it's heard.")
                }
            }
            Section {
                Picker("The switch is", selection: Binding(
                    get: { store.results.advancedDictation ?? "" }, set: { store.results.advancedDictation = $0 }
                )) {
                    if store.results.advancedDictation == nil { Text("Choose").tag("") }
                    ForEach(["On", "Off", "Not there"], id: \.self) { Text($0).tag($0) }
                }
            } header: {
                Text("One thing to look up")
            } footer: {
                Text("In Settings, General, Keyboard: is \u{201C}Advanced Dictation Preview\u{201D} on, off or not there?")
            }
        }
        .navigationTitle("Check this phone")
        .navigationBarBackButtonHidden(doing != nil)
        .awake(doing != nil)
        .onDisappear {
            recorder.cancelLine()
            recorder.close()
        }
    }

    private func add(_ what: String, _ ok: Bool, _ detail: String) {
        store.results.check.append(CheckLine(what: what, ok: ok, detail: detail))
    }

    private func check() async {
        store.results.check = []
        defer { doing = nil }

        doing = "Asking for permission"
        let microphone = await AVAudioApplication.requestRecordPermission()
        add("Microphone", microphone, microphone ? "allowed" : "not allowed: turn it on in Settings")
        let speech = await Self.askForSpeech()
        add("Speech", speech == .authorized, speech == .authorized ? "allowed" : "not allowed: turn it on in Settings")

        doing = "Recording for a second"
        await tryRecording()

        for language in Language.allCases {
            for region in ["en-US", "es-US", "es-MX"] where region.hasPrefix(language == .english ? "en" : "es") {
                let wanted = Locale(identifier: region)
                let dictation = await DictationTranscriber.supportedLocale(equivalentTo: wanted)?.identifier(.bcp47)
                let newer = await SpeechTranscriber.supportedLocale(equivalentTo: wanted)?.identifier(.bcp47)
                add(
                    "\(region) offered", dictation != nil,
                    "dictation: \(dictation ?? "no"), newer: \(newer ?? "no"), at most \(AssetInventory.maximumReservedLocales) languages"
                )
            }
            for way in [Way.plain, .newer] {
                doing = "Getting the speech files, \(language.title)"
                do {
                    try await limited(600) { try await Listener.install(language, way) }
                    add("\(language.title) speech files, \(way == .plain ? "dictation" : "newer")", true, "ready")
                } catch {
                    add("\(language.title) speech files, \(way == .plain ? "dictation" : "newer")", false, failureKind(error))
                }
            }
            doing = "Building the taught names, \(language.title)"
            let build: ModelBuild
            if let locale = await Listener.locale(language, .model) {
                build = await TaughtModel.build(language, locale: locale, names: store.script[language].taught)
            } else {
                build = ModelBuild(milliseconds: 0, failure: "languageNotOffered")
            }
            store.results.taughtModels[language.rawValue] = build
            add(
                "\(language.title) names built in", build.failure == nil,
                build.failure.map { "not offered: \($0)" } ?? "\(Double(build.milliseconds) / 1000) s"
            )
        }

        if let clip = Bundle.main.url(forResource: "english-1", withExtension: "aiff") {
            await tryRoutes(clip, "english-1", choose: true)
        }

        for (name, language) in Self.clips {
            guard let file = Bundle.main.url(forResource: name, withExtension: "aiff") else {
                add(name, false, "clip missing")
                continue
            }
            for way in Way.first {
                doing = "Hearing a test clip: \(way.title)"
                let heard = await Listener.listen(file: file, language: language, way: way, names: store.script[language].taught)
                add("\(name), \(way.title.lowercased())", !(heard.text ?? "").isEmpty, Self.say(heard))
                if way == .newer, let text = heard.text, !text.isEmpty {
                    let mended = mendNames(text, names: store.script[language].taughtMedicines)
                    add("\(name), \(Way.mended.title.lowercased())", true, mended)
                }
            }
        }

        doing = "Asking the phone's model"
        let summary = await Summarizer.sum(Self.sampleVisit)
        let failure = summary.unavailable ?? summary.pieces.first?.failure ?? summary.combined?.failure
        let items = summary.combined?.items ?? []
        add(
            "The phone's model", failure == nil && !items.isEmpty,
            failure ?? items.map { "\($0.kind): \($0.what)\($0.quoted ? "" : " (words not found)")" }.joined(separator: "\n")
        )
        store.results.checkedAt = .now
    }

    private static func say(_ heard: Heard) -> String {
        let text = heard.text ?? ""
        let came = heard.failure ?? (text.isEmpty ? "nothing heard" : text)
        return "\(came) (\(heard.milliseconds) ms\(heard.detail.isEmpty ? "" : "; " + heard.detail))"
    }

    /// Hears one English recording by every route to dictation, and says what each gave back. With `choose`, the
    /// first route that hears with nothing taught and with hints becomes the app's.
    private func tryRoutes(_ file: URL, _ name: String, choose: Bool) async {
        let names = store.script.english.taught
        var hearing: [Route] = []
        for route in Route.allCases {
            var heardAll = true
            for way in [Way.plain, .hints, .model] {
                // The taught ways are tried only where the plain one heard.
                if way != .plain, !heardAll { break }
                doing = "Trying \(name): \(route.title), \(way.title.lowercased())"
                let heard = await Listener.listen(file: file, language: .english, way: way, names: names, limit: 20, route: route)
                let ok = !(heard.text ?? "").isEmpty
                add("\(name), \(route.title), \(way.title.lowercased())", ok, Self.say(heard))
                if way != .model, !ok { heardAll = false }
            }
            if heardAll { hearing.append(route) }
        }
        guard choose else { return }
        let best = Route.preferred.first(where: hearing.contains)
        store.results.route = best
        Route.chosen = best ?? .longBuffers
        add(
            "A route to dictation", !hearing.isEmpty,
            hearing.isEmpty ? "none heard: the taught ways can't run" : "using: \(Route.chosen.title). Heard by: \(hearing.map(\.title).joined(separator: "; "))"
        )
    }

    /// The reader's own voice in place of the Mac's: one made-up line, tried by every route and then deleted.
    private func speak() async {
        defer { doing = nil }
        let take = Take(reader: 0, round: .quiet, line: 0)
        let file = Recorder.file(take)
        defer { try? FileManager.default.removeItem(at: file) }
        if recorder.line == nil {
            do { try recorder.startLine(take) } catch { add("Your voice", false, failureKind(error)) }
            return
        }
        do {
            _ = try await recorder.finishLine(tail: 0)
            recorder.close()
        } catch {
            add("Your voice", false, failureKind(error))
            return
        }
        store.results.check.removeAll { $0.what.hasPrefix("your voice") }
        await tryRoutes(file, "your voice", choose: false)
        doing = "Trying your voice: newer transcriber"
        let heard = await Listener.listen(file: file, language: .english, way: .newer, names: [])
        add("your voice, newer transcriber", !(heard.text ?? "").isEmpty, Self.say(heard))
        if let text = heard.text, !text.isEmpty {
            add("your voice, \(Way.mended.title.lowercased())", true, mendNames(text, names: store.script.english.taughtMedicines))
        }
    }

    private func tryRecording() async {
        let take = Take(reader: 0, round: .quiet, line: 0)
        defer {
            recorder.cancelLine()
            recorder.close()
            try? FileManager.default.removeItem(at: Recorder.file(take))
        }
        do {
            try recorder.startLine(take)
            try? await Task.sleep(for: .seconds(1))
            let file = try AVAudioFile(forReading: Recorder.file(try await recorder.finishLine(tail: 0).take))
            let seconds = Double(file.length) / file.processingFormat.sampleRate
            add("Recording", seconds > 0.5, "\(seconds.formatted(.number.precision(.fractionLength(1)))) s kept")
        } catch {
            add("Recording", false, failureKind(error))
        }
    }

    /// The answer comes on another thread, so this isn't tied to the main one.
    private nonisolated static func askForSpeech() async -> SFSpeechRecognizerAuthorizationStatus {
        await withCheckedContinuation { answer in SFSpeechRecognizer.requestAuthorization { answer.resume(returning: $0) } }
    }
}
