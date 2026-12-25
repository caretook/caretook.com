import SwiftUI

struct HomeView: View {
    @Environment(Store.self) private var store

    var body: some View {
        NavigationStack {
            List {
                step(
                    1, "Check this phone", "About 5 minutes, on your own. Do this before anyone reads.",
                    done: store.results.checkedAt != nil
                ) { CheckView() }
                step(
                    2, "Jot lines", "Each reader reads short made-up lines, one at a time.",
                    done: store.openWith != nil, shut: store.results.checkedAt == nil ? "Check this phone first." : nil
                ) { LinesView() }
                step(
                    3, "The visit", "Two or three people read a made-up doctor's visit with the phone on the table.",
                    done: store.results.halfHourHeard != nil, shut: visitShut
                ) { VisitView() }
                step(
                    4, "Finish", "See the counts, share the results and delete the recordings.",
                    done: store.results.recordingsDeletedAt != nil
                ) { FinishView() }
                if let failure = store.saveFailure {
                    Text("The results couldn't be saved: \(failure)").foregroundStyle(.red)
                }
            }
            .navigationTitle("Audio trial")
            #if targetEnvironment(simulator)
            // Only in the simulator, where nobody can tap: `-show lines` or `-show round` opens that screen to be looked at.
            .navigationDestination(isPresented: .constant(UserDefaults.standard.string(forKey: "show") == "lines")) { LinesView() }
            .navigationDestination(isPresented: .constant(UserDefaults.standard.string(forKey: "show") == "round")) {
                RoundView(reader: 1, round: .quiet)
            }
            .navigationDestination(isPresented: .constant(UserDefaults.standard.string(forKey: "show") == "live")) {
                LiveRoundView(reader: 1)
            }
            #endif
        }
    }

    private var visitShut: String? {
        if store.openWith != nil { return nil }
        let marks = Way.taught.map { mark($0, takes: store.results.takes, rows: store.results.rows, script: store.script) }
        if marks.contains(where: { $0.complete && !$0.readers.isEmpty }) {
            return "Shut: the taught names didn't reach 9 of 10 right, or turned too many ordinary words into medicines."
        }
        return "Shut until a reader has read all 24 quiet English lines, and the phone has heard them well enough."
    }

    private func step(
        _ number: Int, _ title: String, _ text: String, done: Bool, shut: String? = nil,
        @ViewBuilder to screen: @escaping () -> some View
    ) -> some View {
        NavigationLink(destination: LazyView(content: screen)) {
            HStack(alignment: .top, spacing: 14) {
                Image(systemName: done ? "checkmark.circle.fill" : shut == nil ? "\(number).circle" : "lock.circle")
                    .font(.title)
                    .foregroundStyle(done ? Color.green : shut == nil ? Color.accentColor : Color.secondary)
                VStack(alignment: .leading, spacing: 4) {
                    Text(title).font(.title3.bold())
                    Text(shut ?? text).foregroundStyle(.secondary)
                }
            }
            .padding(.vertical, 8)
        }
        .disabled(shut != nil)
    }
}

/// A screen made only once it's opened.
struct LazyView<Content: View>: View {
    @ViewBuilder let content: () -> Content
    var body: some View { content() }
}
