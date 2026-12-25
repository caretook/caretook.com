import SwiftUI

/// Who reads what, then the phone hears it all.
struct LinesView: View {
    @Environment(Store.self) private var store
    @State private var reader = 1
    @State private var progress: (done: Int, of: Int)?
    /// Off, a recording is deleted as soon as every way has heard it.
    @AppStorage("keepRecordings") private var keep = false

    var body: some View {
        List {
            Section {
                Picker("Reader", selection: $reader) { ForEach(1 ... 3, id: \.self) { Text("Reader \($0)").tag($0) } }
                    .pickerStyle(.segmented)
                if !store.isRead(reader, .quiet) {
                    NavigationLink {
                        RoundView(reader: reader, round: .quiet)
                    } label: {
                        Text("Read the lines").font(.title2.bold()).frame(maxWidth: .infinity, minHeight: 56)
                    }
                    .listRowBackground(Color.accentColor)
                    .foregroundStyle(.white)
                }
            } footer: {
                if !store.isRead(reader, .quiet) {
                    Text("24 short made-up lines, one at a time, in a quiet room: about 3 minutes. Then the phone hears them every way by itself.")
                }
            }
            Section {
                step("1. Ten lines, recorded", done: store.isRead(reader, .tail), next: nextStep == 1) {
                    RoundView(reader: reader, round: .tail)
                }
                step("2. The same ten, live", done: liveLeft == 0, next: nextStep == 2) { LiveRoundView(reader: reader) }
                step("3. The same ten, with a TV or tap running", done: store.isRead(reader, .tailNoise), next: nextStep == 3) {
                    RoundView(reader: reader, round: .tailNoise)
                }
            } header: {
                Text("The short reading")
            } footer: {
                Text("Ten made-up lines, three times: about 2 minutes each. In the live one nothing is recorded, and the words show as you say them.\(reader == 1 ? " Reader 1's recordings of these lines stay on this phone until they have been copied to the Mac; then delete them under Finish." : "")")
            }
            Section {
                ForEach(Round.first, id: \.self) { round in
                    NavigationLink {
                        RoundView(reader: reader, round: round)
                    } label: {
                        row(round.title, done: store.script.lines(of: round).count - store.unread(reader, round).count, round)
                    }
                    if store.isRead(reader, round) {
                        NavigationLink {
                            KeyboardRoundView(reader: reader, round: round)
                        } label: {
                            row("Same lines, keyboard's microphone", done: typed(round), round)
                        }
                    }
                }
            } header: {
                Text("The first reading")
            } footer: {
                Text("Only for readers who agreed to be recorded. Any round can be skipped, and the keyboard's is only if you like.")
            }
            Section {
                if let progress {
                    ProgressView(value: Double(progress.done), total: Double(max(1, progress.of))) {
                        Text("Hearing \(progress.done) of \(progress.of). Keep the app open.")
                    }
                } else if !waiting.isEmpty {
                    BigButton(title: "Hear the recordings") { Task { await hear(waiting) } }
                } else if !failed.isEmpty {
                    Button("Try the \(failed.count) that failed again") { Task { await hear(failed) } }
                } else {
                    Text(store.results.takes.isEmpty ? "Nothing recorded yet." : "Everything recorded has been heard.")
                }
                Toggle("Keep the recordings until Finish", isOn: $keep)
            } header: {
                Text("Then")
            } footer: {
                Text(keep
                    ? "Recordings stay on this phone until you delete them under Finish."
                    : "Each recording is deleted as soon as every way has heard it, but Reader 1's of the short reading, which stay until copied to the Mac. Left on this phone: \(Recorder.count).")
            }
            CountsView()
        }
        .navigationTitle("Jot lines")
        .navigationBarBackButtonHidden(progress != nil)
        .disabled(progress != nil)
        .awake(progress != nil)
        // Back from a round, the phone hears what's new by itself.
        .onAppear { if progress == nil, !waiting.isEmpty { Task { await hear(waiting) } } }
    }

    private func row(_ title: String, done: Int, _ round: Round) -> some View {
        let all = store.script.lines(of: round).count
        return HStack {
            Text(title)
            Spacer()
            if done == all { Image(systemName: "checkmark").foregroundStyle(.green) } else { Text("\(done) of \(all)").foregroundStyle(.secondary) }
        }
    }

    /// The short reading's first step not yet done; 0 when the first reading isn't, or all are.
    private var nextStep: Int {
        guard store.isRead(reader, .quiet) else { return 0 }
        if !store.isRead(reader, .tail) { return 1 }
        if liveLeft > 0 { return 2 }
        return store.isRead(reader, .tailNoise) ? 0 : 3
    }

    private var liveLeft: Int {
        store.script.lines(of: .tail).filter { store.row(Take(reader: reader, round: .tail, line: $0.line), .live) == nil }.count
    }

    /// One step of the short reading; the next one to do stands out as the screen's big button.
    private func step(_ title: String, done: Bool, next: Bool, @ViewBuilder to screen: @escaping () -> some View) -> some View {
        // The list's own arrow is grey and can't be tinted, so the row draws one that shows on the blue too.
        ZStack {
            NavigationLink(destination: LazyView(content: screen)) { EmptyView() }.opacity(0)
            HStack {
                Text(title).font(next ? .title3.bold() : .body).frame(minHeight: next ? 56 : 0)
                Spacer()
                if done { Image(systemName: "checkmark").foregroundStyle(next ? .white : .green) }
                Image(systemName: "chevron.right").font(.footnote.bold()).foregroundStyle(next ? Color.white : Color(.tertiaryLabel))
            }
        }
        .listRowBackground(next ? Color.accentColor : nil)
        .foregroundStyle(next ? .white : .primary)
    }

    private func typed(_ round: Round) -> Int {
        store.results.rows.filter { $0.reader == reader && $0.round == round && $0.way == .keyboard }.count
    }

    private typealias Listen = (take: Take, way: Way)

    private var pairs: [Listen] {
        store.results.takes.filter { Recorder.exists(Recorder.file($0)) }.flatMap { take in
            Way.hearing(take.round).map { (take, $0) }
        }
    }
    private var waiting: [Listen] { pairs.filter { store.row($0.take, $0.way) == nil } }
    /// Ways this phone doesn't offer stay as they are.
    private var failed: [Listen] {
        pairs.filter {
            let failure = store.row($0.take, $0.way)?.failure
            return failure != nil && failure != "notOffered" && failure != "languageNotOffered"
        }
    }

    private func hear(_ listens: [Listen]) async {
        progress = (0, listens.count)
        // One language at a time: switching makes the phone load another.
        for (take, way) in listens.sorted(by: { ($0.take.round == .spanish ? 1 : 0) < ($1.take.round == .spanish ? 1 : 0) }) {
            let language = take.round.language
            let heard = await Listener.listen(
                file: Recorder.file(take), language: language, way: way, names: store.script[language].taught,
                upTo: way.endsAtTap ? store.tapAt(take) : nil, silenceAfter: way.silenceAfter, confidence: way.asksConfidence
            )
            store.set(
                way, for: take, heard: heard.text, failure: heard.failure, milliseconds: heard.milliseconds,
                sureness: heard.sureness
            )
            progress?.done += 1
        }
        if !keep { deleteHeard() }
        progress = nil
    }

    /// Deletes each recording every way has heard. One that failed, or that dictation gave no words for, is kept
    /// to be heard again. Reader 1's of the short reading stay, to be copied to the Mac and heard there again.
    private func deleteHeard() {
        for take in store.results.takes where Recorder.exists(Recorder.file(take)) {
            if take.round.isTail, take.reader == 1 { continue }
            let heard = Way.hearing(take.round).allSatisfy { way in
                guard let row = store.row(take, way) else { return false }
                if let failure = row.failure { return failure == "notOffered" || failure == "languageNotOffered" }
                return !(row.heard ?? "").isEmpty
            }
            if heard { try? FileManager.default.removeItem(at: Recorder.file(take)) }
        }
    }
}

/// One line at a time, one button.
struct RoundView: View {
    @Environment(Store.self) private var store
    @Environment(Recorder.self) private var recorder
    @Environment(\.dismiss) private var dismiss
    let reader: Int
    let round: Round
    private var lines: [ScriptLine] { store.script.lines(of: round) }
    private func place(_ line: ScriptLine) -> Int { (lines.firstIndex(of: line) ?? 0) + 1 }
    /// A line being read over, though it's recorded.
    @State private var over: ScriptLine?
    @State private var last: ScriptLine?
    @State private var problem: String?

    var body: some View {
        VStack(spacing: 24) {
            if let line = over ?? store.unread(reader, round).first {
                Text(round.isTail ? "Reader \(reader), line \(place(line)) of \(lines.count)" : "Reader \(reader), line \(line.line)")
                    .foregroundStyle(.secondary)
                if round.isNoisy { Text("With the TV or tap running").foregroundStyle(.secondary) }
                Spacer()
                Text(line.text)
                    .font(.system(size: 38, weight: .semibold))
                    .multilineTextAlignment(.center)
                    .minimumScaleFactor(0.6)
                Label("Recording, read it now", systemImage: "waveform")
                    .foregroundStyle(.red)
                    .opacity(recorder.line == nil ? 0 : 1)
                Spacer()
                if let problem { Text(problem).foregroundStyle(.red) }
                if recorder.line == nil {
                    BigButton(title: "Record") { start(line) }
                } else {
                    BigButton(title: "Next", tint: .green) { finish(line) }.disabled(recorder.ending)
                }
                Button("Again") { again(line) }
                    .font(.title3)
                    .frame(minHeight: 44)
                    .disabled((recorder.line == nil && last == nil) || recorder.ending)
            } else {
                Spacer()
                Image(systemName: "checkmark.circle.fill").font(.system(size: 60)).foregroundStyle(.green)
                Text("That round is done.").font(.title.bold())
                Text("Go back, and the phone hears them every way by itself.").multilineTextAlignment(.center)
                BigButton(title: "Done") { dismiss() }
                if let last { Button("Read line \(last.line) again") { over = last }.frame(minHeight: 44) }
                if !round.isTail {
                    NavigationLink("If you like: the same lines to the keyboard's microphone") {
                        KeyboardRoundView(reader: reader, round: round)
                    }
                    .frame(minHeight: 44)
                }
                Spacer()
            }
        }
        .padding()
        .navigationTitle(round.title)
        .navigationBarTitleDisplayMode(.inline)
        .awake(true)
        .onAppear { open() }
        .onDisappear {
            recorder.cancelLine()
            recorder.close()
        }
    }

    private func open() {
        do { try recorder.open() } catch { problem = "The microphone isn't ready: \(failureKind(error))" }
    }

    private func start(_ line: ScriptLine) {
        problem = nil
        do { try recorder.startLine(Take(reader: reader, round: round, line: line.line)) } catch {
            problem = "Couldn't record: \(failureKind(error))"
        }
    }

    /// The recording goes on a moment after the tap, then the next line shows.
    private func finish(_ line: ScriptLine) {
        Task {
            do {
                let done = try await recorder.finishLine()
                store.add(done.take, tapAt: done.tapAt)
                last = line
                over = nil
            } catch {
                problem = "That one wasn't kept. Please read it again. (\(failureKind(error)))"
            }
        }
    }

    /// While recording, starts the line over; before it, goes back to the one just read.
    private func again(_ line: ScriptLine) {
        if recorder.line != nil { start(line) } else { over = last }
    }
}

/// One line at a time into the microphone, heard as it is said. The same screen as a recorded round, with the
/// words under the line as they come; nothing is recorded.
struct LiveRoundView: View {
    @Environment(Store.self) private var store
    @Environment(Recorder.self) private var recorder
    @Environment(\.dismiss) private var dismiss
    let reader: Int
    @State private var live = Live()
    @State private var starting = false
    @State private var over: ScriptLine?
    @State private var last: ScriptLine?
    @State private var problem: String?

    private func take(_ line: ScriptLine) -> Take { Take(reader: reader, round: .tail, line: line.line) }
    private var lines: [ScriptLine] { store.script.lines(of: .tail) }
    private var unread: [ScriptLine] { lines.filter { store.row(take($0), .live) == nil } }
    /// A line's place in the round, from 1.
    private func place(_ line: ScriptLine) -> Int { (lines.firstIndex(of: line) ?? 0) + 1 }

    /// The words heard so far. In the simulator, which hears nothing, `-heard <text>` stands in to be looked at.
    private var heardSoFar: String {
        #if targetEnvironment(simulator)
        if let stand = UserDefaults.standard.string(forKey: "heard") { return stand }
        #endif
        return live.text
    }

    var body: some View {
        VStack(spacing: 24) {
            if let line = over ?? unread.first {
                Text("Reader \(reader), line \(place(line)) of \(lines.count), live").foregroundStyle(.secondary)
                Spacer()
                Text(line.text)
                    .font(.system(size: 38, weight: .semibold))
                    .multilineTextAlignment(.center)
                    .minimumScaleFactor(0.6)
                Label(starting ? "Getting ready…" : "Listening, read it now", systemImage: "waveform")
                    .foregroundStyle(starting ? Color.secondary : Color.red)
                    .opacity(live.listening || starting ? 1 : 0)
                Text(heardSoFar.isEmpty ? " " : heardSoFar)
                    .font(.title3)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .lineLimit(3)
                    .truncationMode(.head)
                Spacer()
                if let problem { Text(problem).foregroundStyle(.red) }
                if live.listening {
                    BigButton(title: "Next", tint: .green) { finish(line) }.disabled(live.ending)
                } else {
                    BigButton(title: "Listen") { start() }.disabled(starting)
                }
                Button("Again") { again() }
                    .font(.title3)
                    .frame(minHeight: 44)
                    .disabled((!live.listening && last == nil) || live.ending || starting)
            } else {
                Spacer()
                Image(systemName: "checkmark.circle.fill").font(.system(size: 60)).foregroundStyle(.green)
                Text("That round is done.").font(.title.bold())
                BigButton(title: "Done") { dismiss() }
                if let last { Button("Read line \(last.line) again") { over = last }.frame(minHeight: 44) }
                Spacer()
            }
        }
        .padding()
        .navigationTitle("The same ten, live")
        .navigationBarTitleDisplayMode(.inline)
        .awake(true)
        .onAppear {
            do { try recorder.open() } catch { problem = "The microphone isn't ready: \(failureKind(error))" }
        }
        .onDisappear {
            live.cancel()
            recorder.close()
        }
    }

    private func start() {
        problem = nil
        starting = true
        Task {
            defer { starting = false }
            do { try await live.start(language: .english, names: store.script.english.taught) } catch {
                live.cancel()
                problem = "Couldn't listen: \(failureKind(error))"
            }
        }
    }

    private func finish(_ line: ScriptLine) {
        Task {
            let heard = await live.stop()
            store.set(
                .live, for: take(line), heard: heard.text, failure: heard.failure, milliseconds: heard.milliseconds,
                sureness: heard.sureness, stopToFinal: heard.stopToFinal, shown: heard.shown
            )
            if heard.failure != nil {
                problem = "That one wasn't heard (\(heard.failure ?? "")). Tap Again to read it once more, or go on."
            }
            last = line
            over = nil
        }
    }

    /// While listening, starts the line over; before it, goes back to the one just read.
    private func again() {
        if live.listening {
            live.cancel()
            start()
        } else {
            over = last
        }
    }
}

/// The same lines into a text box, by the keyboard's own microphone.
struct KeyboardRoundView: View {
    @Environment(Store.self) private var store
    let reader: Int
    let round: Round
    @State private var text = ""
    @State private var saving = false
    /// Makes a new box for each line and each try, so late words can't fall into the next.
    @State private var box = 0
    @FocusState private var focused: Bool

    private var line: ScriptLine? {
        store.script.lines(of: round).first { store.row(take($0), .keyboard) == nil }
    }

    private func take(_ line: ScriptLine) -> Take { Take(reader: reader, round: round, line: line.line) }

    var body: some View {
        VStack(spacing: 16) {
            if let line {
                Text("Reader \(reader), line \(line.line)").foregroundStyle(.secondary)
                Text(line.text).font(.title.bold()).multilineTextAlignment(.center).minimumScaleFactor(0.6)
                TextField("Tap the keyboard's microphone and read", text: $text, axis: .vertical)
                    .id(box)
                    .textFieldStyle(.roundedBorder)
                    .font(.title3)
                    .focused($focused)
                if round == .spanish { Text("Switch to the Spanish keyboard first.").foregroundStyle(.secondary) }
                BigButton(title: saving ? "Saving…" : text.isEmpty ? "Nothing came out" : "Next", tint: text.isEmpty ? .gray : .green) {
                    Task { await save(line) }
                }
                .disabled(saving)
                Button("Again") { clear() }.font(.title3).frame(minHeight: 44).disabled(saving)
                Spacer()
            } else {
                Spacer()
                Image(systemName: "checkmark.circle.fill").font(.system(size: 60)).foregroundStyle(.green)
                Text("The keyboard's round is done.").font(.title.bold())
                Spacer()
            }
        }
        .padding()
        .navigationTitle(round.title)
        .navigationBarTitleDisplayMode(.inline)
        .awake(true)
        .onAppear { focused = line != nil }
    }

    private func save(_ line: ScriptLine) async {
        saving = true
        // Leaving the box ends dictation; its last words can come a moment later.
        focused = false
        try? await Task.sleep(for: .milliseconds(800))
        store.set(.keyboard, for: take(line), heard: text, failure: nil, milliseconds: nil)
        clear()
        saving = false
    }

    private func clear() {
        text = ""
        box += 1
        Task {
            try? await Task.sleep(for: .milliseconds(100))
            focused = true
        }
    }
}

/// Names right of names said, per round and way, and whether the mark is met.
struct CountsView: View {
    @Environment(Store.self) private var store

    var body: some View {
        ForEach(Round.allCases, id: \.self) { round in
            let rows = store.results.rows.filter { $0.round == round }
            if !rows.isEmpty {
                Section {
                    Grid(alignment: .leading, horizontalSpacing: 12, verticalSpacing: 8) {
                        GridRow {
                            Text("Way")
                            Text("Names")
                            Text("Other")
                            Text("Last word")
                        }
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        ForEach(Way.allCases, id: \.self) { way in
                            let counts = rows.filter { $0.way == way }.map(\.count)
                            if !counts.isEmpty {
                                GridRow {
                                    Text(way.title)
                                    Text("\(counts.map(\.medicinesHeard.count).reduce(0, +)) of \(counts.map(\.medicinesSaid.count).reduce(0, +))")
                                    Text("\(counts.map { ($0.otherMedicines ?? []).count }.reduce(0, +))")
                                    Text("\(rows.filter { $0.way == way && $0.lastWordRight == true }.count) of \(counts.count)")
                                }
                            }
                        }
                    }
                    if round == .quiet { verdict }
                } header: {
                    Text(round.title)
                } footer: {
                    Text("Medicine names right of those said; medicines heard that the line didn't say; lines whose last word was heard.")
                }
            }
        }
    }

    @ViewBuilder private var verdict: some View {
        let marks = Way.taught.map { mark($0, takes: store.results.takes, rows: store.results.rows, script: store.script) }
        if let way = store.openWith {
            Label("Pass, with \(way.title.lowercased()). The visit is open.", systemImage: "checkmark.circle.fill").foregroundStyle(.green)
        } else if marks.contains(where: { $0.complete && !$0.readers.isEmpty }) {
            Label("Stop: the taught names missed the mark.", systemImage: "xmark.octagon.fill").foregroundStyle(.red)
        } else {
            Text("No verdict until a reader's 24 lines are all read and heard.").foregroundStyle(.secondary)
        }
    }
}
