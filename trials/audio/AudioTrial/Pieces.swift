import Foundation

/// A transcript's sentences, each with the space after it, so that joined they give the text back.
func sentences(_ text: String) -> [String] {
    var found: [String] = []
    var current = ""
    var ended = false
    let characters = Array(text)
    for (at, character) in characters.enumerated() {
        if ended, !character.isWhitespace {
            // "Dr. Lee" and "2 p.m. on" go on: a title, or a small letter next.
            let word = current.split(whereSeparator: \.isWhitespace).last.map { $0.lowercased() } ?? ""
            if !["dr.", "dra.", "mr.", "mrs.", "ms."].contains(word), !character.isLowercase {
                found.append(current)
                current = ""
            }
            ended = false
        }
        current.append(character)
        if ".?!".contains(character), at + 1 < characters.count, characters[at + 1].isWhitespace { ended = true }
        if character.isNewline { ended = true }
    }
    if !current.isEmpty { found.append(current) }
    return found
}

/// Cuts a transcript at sentence ends into pieces of at most `limit` words, losing nothing.
/// Only a sentence longer than a piece is cut, between words.
func pieces(_ text: String, limit: Int = 350) -> [String] {
    func count(_ text: String) -> Int { text.split(whereSeparator: \.isWhitespace).count }

    /// A sentence too long for one piece, in parts that fit.
    func parts(_ sentence: String) -> [String] {
        guard count(sentence) > limit else { return [sentence] }
        var parts: [String] = []
        var current = ""
        var words = 0
        var inWord = false
        for character in sentence {
            if !character.isWhitespace, !inWord {
                if words == limit {
                    parts.append(current)
                    current = ""
                    words = 0
                }
                words += 1
            }
            inWord = !character.isWhitespace
            current.append(character)
        }
        return parts + [current]
    }

    var found: [String] = []
    var current = ""
    for sentence in sentences(text).flatMap(parts) {
        if !current.isEmpty, count(current) + count(sentence) > limit {
            found.append(current)
            current = ""
        }
        current += sentence
    }
    return current.isEmpty ? found : found + [current]
}

/// Whether the words a summary item rests on are in the transcript, in that order and unbroken.
func isQuoted(_ words: String, in transcript: String) -> Bool {
    let quote = plainWords(words)
    return !quote.isEmpty && " \(plainWords(transcript).joined(separator: " ")) ".contains(" \(quote.joined(separator: " ")) ")
}
