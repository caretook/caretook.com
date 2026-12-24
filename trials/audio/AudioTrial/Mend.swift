import Foundation

/// Mends misspelled names after hearing: a word, or up to three in a row, close to a known name becomes that name
/// with a "?" after it, since it is a guess. Names already right are left alone. One-word names only.
func mendNames(_ text: String, names: [String]) -> String {
    let wanted = names.compactMap { name -> (name: String, letters: [Character])? in
        let words = plainWords(name)
        return words.count == 1 ? (name, Array(words[0])) : nil
    }
    let tokens = text.split(whereSeparator: \.isWhitespace).map(String.init)
    let plain = tokens.map { plainWords($0).joined() }
    let exact = Set(wanted.map { String($0.letters) })

    var found: [(start: Int, length: Int, name: String, off: Double)] = []
    for start in tokens.indices {
        for length in 1 ... 3 where start + length <= tokens.count {
            let window = plain[start ..< start + length]
            // A name heard right is never part of a guess.
            if window.contains(where: exact.contains) || window.contains(where: \.isEmpty) { continue }
            let letters = Array(window.joined())
            guard letters.count >= 5 else { continue }
            for (name, target) in wanted {
                let off = distance(letters, target) / Double(target.count)
                if off <= (length == 1 ? 0.25 : 0.2) { found.append((start, length, name, off)) }
            }
        }
    }

    // The closest first; a guess never overlaps a closer one.
    var taken = Array(repeating: false, count: tokens.count)
    var mended: [Int: (length: Int, name: String)] = [:]
    for guess in found.sorted(by: { ($0.off, $0.length, $0.start) < ($1.off, $1.length, $1.start) }) {
        let range = guess.start ..< guess.start + guess.length
        if taken[range].contains(true) { continue }
        for at in range { taken[at] = true }
        mended[guess.start] = (guess.length, guess.name)
    }

    var out: [String] = []
    var at = 0
    while at < tokens.count {
        if let guess = mended[at] {
            let last = tokens[at + guess.length - 1]
            let tail = String(last.reversed().prefix { !$0.isLetter && !$0.isNumber }.reversed())
            out.append(guess.name + "?" + tail)
            at += guess.length
        } else {
            out.append(tokens[at])
            at += 1
        }
    }
    return out.joined(separator: " ")
}

/// Letters a hearing mixes up: a change within a group costs half.
private let alike: [Set<Character>] = [
    ["a", "e", "i", "o", "u", "y"], ["c", "s", "z", "x"], ["c", "k", "q", "g"], ["b", "p"], ["d", "t"],
    ["f", "v"], ["m", "n"], ["g", "j"],
]

private func cost(_ a: Character, _ b: Character) -> Double {
    a == b ? 0 : alike.contains { $0.contains(a) && $0.contains(b) } ? 0.5 : 1
}

/// How many letters apart two words are.
private func distance(_ a: [Character], _ b: [Character]) -> Double {
    var row = (0 ... b.count).map(Double.init)
    for i in a.indices {
        var next = [Double(i + 1)]
        for j in b.indices {
            next.append(min(row[j] + cost(a[i], b[j]), row[j + 1] + 1, next[j] + 1))
        }
        row = next
    }
    return row[b.count]
}
