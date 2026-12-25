import SwiftUI

/// The room: a made-up visit recorded with the phone locked, written out and summed up; then half an hour.
struct VisitView: View {
    @Environment(Store.self) private var store
    @Environment(Recorder.self) private var recorder
    @State private var working: String?
    @State private var problem: String?

    private static let halfHour = 1800.0
    private static let sideCheckAfter = 120.0

    private var visitRunning: Bool { recorder.running == Recorder.visitFile }
    private var halfHourRunning: Bool { recorder.running == Recorder.halfHourFile }

    var body: some View {
        List {
            Section("1. Read the visit") {
                if visitRunning {
                    Text("Recording. Lock the phone and put it on the table, about a metre from everyone. Then read.")
                    Text(clock(recorder.elapsed)).font(.largeTitle.monospacedDigit())
                    BigButton(title: "Stop", tint: .red) { recorder.stopRun() }
                } else {
                    Text("Two or three people read the visit from paper or another screen, one voice each. Only people who agreed to be recorded.")
                    if let run = store.results.visit { runLine(run) }
                    BigButton(title: store.results.visit == nil ? "Start" : "Record it again") { startVisit() }
                        .disabled(busy)
                }
            }
            if store.results.visit?.endedAt != nil {
                Section("2. Write it out") {
                    if store.results.visitHeard.isEmpty {
                        Text("The phone writes the visit out two ways and sums each up. Keep the app open.")
                    }
                    ForEach(store.results.visitHeard, id: \.way) { hearing($0) }
                    BigButton(title: store.results.visitHeard.isEmpty ? "Write it out" : "Write it out again") {
                        Task { await writeOut() }
                    }
                    .disabled(busy || !Recorder.exists(Recorder.visitFile))
                }
                Section("3. The half hour") {
                    if halfHourRunning {
                        Text("Recording. Lock the phone and leave it. Come back in half an hour.")
                        Text(clock(recorder.elapsed)).font(.largeTitle.monospacedDigit())
                        Button("Stop early", role: .destructive) { recorder.stopRun() }
                    } else {
                        Text("Nobody reads. The Mac plays the made-up visit beside the phone; please keep other talk out of the room. Unplug the phone first.")
                        if let run = store.results.halfHour { runLine(run) }
                        if let check = store.results.sideCheck {
                            Text("Writing out while locked: \(check.outcome)\(check.failure.map { ", \($0)" } ?? "")")
                        }
                        BigButton(title: store.results.halfHour == nil ? "Start the half hour" : "Start it again") { startHalfHour() }
                            .disabled(busy)
                        if store.results.halfHour?.endedAt != nil {
                            if let heard = store.results.halfHourHeard {
                                Text("Written out in \(clock(Double(heard.milliseconds) / 1000))\(heard.failure.map { ": \($0)" } ?? ""), battery \(percent(heard.batteryStart)) to \(percent(heard.batteryEnd)).")
                            }
                            BigButton(title: "Write out the half hour") { Task { await writeOutHalfHour() } }
                                .disabled(busy || !Recorder.exists(Recorder.halfHourFile))
                        }
                    }
                }
            }
            if let working { Section { HStack { ProgressView(); Text(working) } } }
            if let problem { Section { Text(problem).foregroundStyle(.red) } }
        }
        .navigationTitle("The visit")
        .navigationBarBackButtonHidden(working != nil || recorder.running != nil)
        .awake(working != nil)
    }

    private var busy: Bool { working != nil || recorder.running != nil }

    private func clock(_ seconds: Double) -> String {
        Duration.seconds(seconds.rounded()).formatted(.time(pattern: .minuteSecond))
    }

    private func percent(_ battery: Double) -> String { battery < 0 ? "unknown" : "\(Int((battery * 100).rounded()))%" }

    @ViewBuilder private func runLine(_ run: RecordingRun) -> some View {
        if let recorded = run.recordedSeconds, let clock = run.clockSeconds, let battery = run.batteryEnd {
            Text("Recorded \(self.clock(recorded)) of \(self.clock(clock)), \(self.clock(run.lockedSeconds)) of it locked. Battery \(percent(run.batteryStart)) to \(percent(battery)), heat \(run.heatHighest ?? run.heatStart).")
        } else {
            Text(run.endedAt == nil ? "The last one was cut off. Please record it again." : "Nothing was kept. Please record it again.")
        }
    }

    @ViewBuilder private func hearing(_ hearing: RoomHearing) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(hearing.way.title).font(.headline)
            if let failure = hearing.failure {
                Text("Not written out: \(failure)").foregroundStyle(.red)
            } else {
                Text("\(hearing.count.medicinesHeard.count) of \(hearing.count.medicinesSaid.count) medicine names right, in \(clock(Double(hearing.milliseconds) / 1000))")
            }
            if let summary = hearing.summary {
                if let why = summary.unavailable { Text("No summary, the phone's model is off or missing: \(why)") }
                let failures = (summary.pieces + [summary.combined].compactMap { $0 }).compactMap(\.failure)
                if !failures.isEmpty { Text("The model failed on \(failures.count): \(failures.joined(separator: ", "))") }
                ForEach(summary.combined?.items ?? [], id: \.self) { item in
                    Text("\u{2022} \(item.what)\(item.quoted ? "" : " (its words aren't in the transcript)")").font(.subheadline)
                }
            }
        }
    }

    // MARK: The visit

    private func startVisit() {
        problem = nil
        do {
            try recorder.startRun(Recorder.visitFile) { store.results.visit = $0 }
            store.results.visitHeard = []
            store.results.recordingsDeletedAt = nil
        } catch { problem = "Couldn't record: \(failureKind(error))" }
    }

    private func writeOut() async {
        guard let best = store.openWith else { return }
        defer { working = nil }
        store.results.visitHeard = []
        let line = store.script.visitLine
        let english = store.script.english
        for way in [best, .newer] {
            working = "Writing the visit out: \(way.title.lowercased())"
            let heard = await Listener.listen(
                file: Recorder.visitFile, language: .english, way: way, names: english.taught, setting: .room, limit: 900,
                silenceAfter: way == .newer ? 0 : 0.5
            )
            var hearing = RoomHearing(
                way: way, heard: heard.text, failure: heard.failure, milliseconds: heard.milliseconds,
                count: countNames(line: line, heard: heard.text ?? "", taught: english.taughtMedicines, otherKnown: store.script.visitControls + english.lookAlikes)
            )
            // Saved before the model is asked, so a crash there loses no transcript.
            store.results.visitHeard.append(hearing)
            guard let text = heard.text, !text.isEmpty else { continue }
            working = "Summing it up: \(way.title.lowercased())"
            hearing.summary = await Summarizer.sum(text)
            store.results.visitHeard[store.results.visitHeard.count - 1] = hearing
            // The newer one's names mended after, counted beside it; no summary of its own.
            if way == .newer {
                let mended = mendNames(text, names: english.taughtMedicines)
                store.results.visitHeard.append(RoomHearing(
                    way: .mended, heard: mended, failure: nil, milliseconds: heard.milliseconds,
                    count: countNames(line: line, heard: mended, taught: english.taughtMedicines, otherKnown: store.script.visitControls + english.lookAlikes)
                ))
            }
        }
    }

    // MARK: The half hour

    private func startHalfHour() {
        guard let best = store.openWith else { return }
        guard !Phone.isPluggedIn else { return problem = "Unplug the phone first, or the battery count means nothing." }
        problem = nil
        do {
            store.results.sideCheck = nil
            store.results.halfHourHeard = nil
            try recorder.startRun(Recorder.halfHourFile, limit: Self.halfHour) { run in
                store.results.halfHour = run
                let passed = Date.now.timeIntervalSince(run.startedAt)
                // The first moment past two minutes that the phone is locked; without a passcode it never says so.
                let away = Phone.isLocked || (Phone.isInBackground && passed >= Self.sideCheckAfter + 60)
                if run.endedAt == nil, passed >= Self.sideCheckAfter, away, store.results.sideCheck == nil {
                    startSideCheck(best)
                }
            }
        } catch { problem = "Couldn't record: \(failureKind(error))" }
    }

    private func startSideCheck(_ way: Way) {
        store.results.sideCheck = SideCheck(
            outcome: "running", lockedAtStart: Phone.isLocked, backgroundAtStart: Phone.isInBackground
        )
        let english = store.script.english
        let line = store.script.visitLine
        Task {
            let heard = await Listener.listen(
                file: Recorder.visitFile, language: .english, way: way, names: english.taught, setting: .room, limit: 900,
                silenceAfter: way == .newer ? 0 : 0.5
            )
            let count = countNames(line: line, heard: heard.text ?? "", taught: english.taughtMedicines, otherKnown: store.script.visitControls + english.lookAlikes)
            store.results.sideCheck?.outcome =
                heard.failure == nil ? "finished" : heard.failure == "timedOut" ? "stalled" : "failed"
            store.results.sideCheck?.failure = heard.failure
            store.results.sideCheck?.milliseconds = heard.milliseconds
            store.results.sideCheck?.medicinesHeard = count.medicinesHeard.count
            store.results.sideCheck?.medicinesSaid = count.medicinesSaid.count
            store.results.sideCheck?.lockedAtEnd = Phone.isLocked
            store.results.sideCheck?.backgroundAtEnd = Phone.isInBackground
        }
    }

    private func writeOutHalfHour() async {
        guard let best = store.openWith else { return }
        defer { working = nil }
        working = "Writing out the half hour. Keep the app open."
        let battery = Phone.battery
        let heard = await Listener.listen(
            file: Recorder.halfHourFile, language: .english, way: best, names: store.script.english.taught,
            setting: .room, limit: 3600
        )
        // The text goes no further than its length.
        store.results.halfHourHeard = HalfHourHearing(
            way: best, failure: heard.failure, milliseconds: heard.milliseconds,
            words: heard.text.map { plainWords($0).count }, batteryStart: battery, batteryEnd: Phone.battery, heatEnd: Phone.heat
        )
    }
}
