import Foundation
import FoundationModels

/// One thing the visit asked for, and the words of the transcript it rests on.
@Generable
struct VisitItem {
    @Guide(description: "What was said, in one short sentence, with names and numbers copied as they are")
    var what: String
    @Guide(description: "The exact words from the transcript that say it, copied without a change")
    var words: String
}

/// What the phone's model fills in for a piece of the visit, and for the whole.
@Generable
struct VisitForm {
    @Guide(description: "Changes to a medicine: its dose, its time, starting or stopping it")
    var medicineChanges: [VisitItem]
    @Guide(description: "Other things the patient or caretaker was told to do or not to do")
    var instructions: [VisitItem]
    @Guide(description: "Tests, appointments and calls still to come, with their dates")
    var followUps: [VisitItem]
}

/// One item as kept: `quoted` says whether its words really are in the transcript.
struct SummaryItem: Codable, Hashable {
    var kind: String
    var what: String
    var words: String
    var quoted: Bool
}

struct SummaryAnswer: Codable, Hashable {
    var items: [SummaryItem] = []
    var failure: String?
    var milliseconds = 0
}

struct SummaryOutcome: Codable, Hashable {
    /// Why the model couldn't be asked; nil when it was.
    var unavailable: String?
    var pieces: [SummaryAnswer] = []
    var combined: SummaryAnswer?
}

/// Sums up a transcript with the phone's own model, a piece at a time.
enum Summarizer {
    /// `available`, or why not.
    static var state: String {
        switch SystemLanguageModel.default.availability {
        case .available: return "available"
        case .unavailable(.deviceNotEligible): return "deviceNotEligible"
        case .unavailable(.appleIntelligenceNotEnabled): return "appleIntelligenceNotEnabled"
        case .unavailable(.modelNotReady): return "modelNotReady"
        case .unavailable: return "unavailable"
        }
    }

    private static let rules = """
    You take notes from the transcript of a doctor's visit. \
    Copy names and numbers exactly as they are in the transcript. \
    Leave out anything that isn't said. If a list has nothing, leave it empty. \
    For each item, copy the exact words of the transcript it rests on.
    """

    static func sum(_ transcript: String) async -> SummaryOutcome {
        guard state == "available" else { return SummaryOutcome(unavailable: state) }
        var outcome = SummaryOutcome()
        for piece in pieces(transcript) {
            outcome.pieces.append(await ask("This part of the transcript:\n\(piece)", transcript: transcript))
        }
        let items = outcome.pieces.flatMap(\.items)
        guard !items.isEmpty else { return outcome }
        let notes = items.map { "- \($0.kind): \($0.what) (words: \"\($0.words)\")" }.joined(separator: "\n")
        outcome.combined = await ask(
            """
            These notes were taken from the parts of one visit, in order. Put them together: \
            keep every different item once, change nothing in it, and copy its words as they are.
            \(notes)
            """,
            transcript: transcript
        )
        return outcome
    }

    /// Asks in a session of its own, so no piece fills another's window.
    private static func ask(_ prompt: String, transcript: String) async -> SummaryAnswer {
        let start = ContinuousClock.now
        do {
            let items = try await limited(120) {
                let form = try await LanguageModelSession(instructions: rules).respond(
                    to: prompt, generating: VisitForm.self, options: GenerationOptions(sampling: .greedy)
                ).content
                return [("medicine change", form.medicineChanges), ("instruction", form.instructions), ("follow-up", form.followUps)]
                    .flatMap { kind, items in
                        items.map {
                            SummaryItem(kind: kind, what: $0.what, words: $0.words, quoted: isQuoted($0.words, in: transcript))
                        }
                    }
            }
            return SummaryAnswer(items: items, milliseconds: milliseconds(since: start))
        } catch {
            return SummaryAnswer(failure: failureKind(error), milliseconds: milliseconds(since: start))
        }
    }
}
