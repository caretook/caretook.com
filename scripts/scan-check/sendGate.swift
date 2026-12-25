// The camera's send gate, run by itself: xcrun swiftc -o <out> apps/web/ios/App/App/SendGate.swift
// scripts/scan-check/sendGate.swift && <out>. A send that waited when the scan was held must not stop every
// send after it (the user, 2026-12-24: "done, scan another ... doesn't start the next scan correctly").
import Foundation

@MainActor func run() -> Int32 {
    var sent = 0
    let gate = SendGate(every: 0.1) { sent += 1 }
    let spin = { (seconds: TimeInterval) in RunLoop.main.run(until: Date().addingTimeInterval(seconds)) }
    var failed: [String] = []
    let check = { (what: String, ok: Bool) in if !ok { failed.append(what) } }

    gate.changed()
    spin(0.05)
    check("the first change is sent at once", sent == 1)
    // Ten a second while a bottle turns: the next change waits its turn, and the scan is held meanwhile.
    gate.changed()
    gate.drop()
    spin(0.3)
    check("a send dropped while it waited is never sent", sent == 1)
    // The scan goes on: what changes now must be sent.
    gate.changed()
    spin(0.3)
    check("a change after a held scan goes on is sent", sent == 2)
    // And the gate still holds the pace: many changes at once are one send, the last always.
    for _ in 0..<5 { gate.changed() }
    spin(0.3)
    check("many changes in one wait are one send", sent == 3)

    for what in failed { print("FAILED: \(what)") }
    print(failed.isEmpty ? "sendGate: 4 checks passed" : "sendGate: \(failed.count) failed")
    return failed.isEmpty ? 0 : 1
}

exit(MainActor.assumeIsolated { run() })
