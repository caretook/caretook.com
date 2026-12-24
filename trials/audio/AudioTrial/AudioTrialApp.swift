import SwiftUI

@main
struct AudioTrialApp: App {
    @State private var store = Store()
    @State private var recorder = Recorder()

    var body: some Scene {
        WindowGroup {
            HomeView()
                .environment(store)
                .environment(recorder)
        }
    }
}

/// Keeps the screen awake while something runs.
private struct Awake: ViewModifier {
    let on: Bool

    func body(content: Content) -> some View {
        content
            .onChange(of: on, initial: true) { UIApplication.shared.isIdleTimerDisabled = on }
            .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    }
}

extension View {
    func awake(_ on: Bool) -> some View { modifier(Awake(on: on)) }
}

/// The one big button of a screen.
struct BigButton: View {
    let title: String
    var tint: Color = .accentColor
    let action: () -> Void

    var body: some View {
        Button(action: action) { Text(title).font(.title2.bold()).frame(maxWidth: .infinity, minHeight: 56) }
            .buttonStyle(.borderedProminent)
            .tint(tint)
    }
}
