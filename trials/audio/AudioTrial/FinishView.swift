import SwiftUI

struct FinishView: View {
    @Environment(Store.self) private var store
    @Environment(Recorder.self) private var recorder
    @State private var asking = false
    @State private var left = Recorder.count

    var body: some View {
        List {
            if store.results.rows.isEmpty { Text("No counts yet.") }
            CountsView()
            if !store.results.visitHeard.isEmpty {
                Section("The visit") {
                    ForEach(store.results.visitHeard, id: \.way) { hearing in
                        LabeledContent(
                            hearing.way.title,
                            value: hearing.failure ?? "\(hearing.count.medicinesHeard.count) of \(hearing.count.medicinesSaid.count) names right"
                        )
                    }
                }
            }
            Section {
                ShareLink("Share results", item: Store.file)
            } footer: {
                Text("One text file of what was read and what the phone made of it. No sound.")
            }
            Section {
                Button("Delete recordings", role: .destructive) { asking = true }
                    .disabled(left == 0 || recorder.running != nil)
                    .confirmationDialog("Delete every recording? This can't be undone.", isPresented: $asking, titleVisibility: .visible) {
                        Button("Delete recordings", role: .destructive) {
                            left = recorder.deleteAll()
                            if left == 0 { store.results.recordingsDeletedAt = .now }
                        }
                    }
                Text("Recordings left on this phone: \(left)")
            } footer: {
                Text("The counts stay. After this, remove the app.")
            }
        }
        .navigationTitle("Finish")
        .onAppear { left = Recorder.count }
    }
}
