// The Mac's eye for photos of filled sheets (scripts/scan-check/readSheets.mjs builds and runs it; never part of an
// app). It is compiled with the label check's own SheetEye.swift, so a photo is decoded and its codes and digits
// are found here as on the phone.
//
//   sheet-eye look <photo> <grey file>   writes the grey pixels there; one JSON line: {"width", "height", "codes"}
//                                        or {"failed"}
//   sheet-eye digits                     a JSON line {"width", "height", "data" (base64)} a picture on its input;
//                                        a JSON line of its words each, in the same order: [{"text", "turned"}]
//
// It tells what it read to its caller alone.

import Foundation

func say(_ value: Any) {
    guard let data = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]) else { exit(1) }
    FileHandle.standardOutput.write(data + Data("\n".utf8))
}

func fail(_ why: String) -> Never {
    FileHandle.standardError.write(Data("\(why)\n".utf8))
    exit(1)
}

let arguments = Array(CommandLine.arguments.dropFirst())
switch (arguments.first, arguments.count) {
case ("look", 3):
    guard let photo = try? Data(contentsOf: URL(fileURLWithPath: arguments[1])),
        let grey = SheetEye.picture(photo), let codes = SheetEye.codes(photo, in: grey),
        (try? grey.data.write(to: URL(fileURLWithPath: arguments[2]))) != nil
    else {
        say(["failed": "draw"])
        break
    }
    say(["width": grey.width, "height": grey.height, "codes": codes] as [String: Any])
case ("digits", 1):
    while let line = readLine() {
        guard let asked = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any],
            let width = asked["width"] as? Int, let height = asked["height"] as? Int,
            let data = (asked["data"] as? String).flatMap({ Data(base64Encoded: $0) })
        else { fail("a line isn't a picture") }
        let picture = SheetEye.Grey(width: width, height: height, data: data)
        guard let words = SheetEye.digits(picture) else { fail("a digit's picture couldn't be read") }
        say(words)
    }
default:
    FileHandle.standardError.write(Data("usage: sheet-eye look <photo> <grey file> | digits\n".utf8))
    exit(2)
}
