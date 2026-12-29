import Foundation
import NaturalLanguage

// Read bounded batches from a private pipe. No paths, network or model installation.
struct Request: Decodable { let model: String; let texts: [String] }
struct Response: Encodable { let fingerprint: String; let vectors: [String?] }
guard let request = try? JSONDecoder().decode(Request.self, from: FileHandle.standardInput.readDataToEndOfFile()),
      request.model == "word", request.texts.count <= 256 else { exit(1) }
let zh = NLEmbedding.wordEmbedding(for: .simplifiedChinese)
let en = NLEmbedding.wordEmbedding(for: .english)
func signature(_ m: NLEmbedding?) -> String {
    guard let m = m else { return "absent" }
    return "\(m.revision).\(m.dimension)"
}
let fingerprint = "AppleNL/\(request.model)/\(signature(zh))/\(signature(en))"
func encode(_ text: String) -> String? {
    let chinese = text.range(of: "\\p{Han}", options: .regularExpression) != nil
    guard let model = chinese ? zh : en else { return nil }
    var values = [Float](repeating: 0, count: model.dimension)
    func add(_ token: String) {
        if let vector = model.vector(for: token) {
            for i in values.indices { values[i] += Float(vector[i]) }
        }
    }
    let tokenizer = NLTokenizer(unit: .word)
    tokenizer.setLanguage(chinese ? .simplifiedChinese : .english)
    tokenizer.string = text
    tokenizer.enumerateTokens(in: text.startIndex..<text.endIndex) { range, _ in
        let token = String(text[range]).lowercased()
        let stop: Set<String> = ["如何","怎么","什么","为什么","怎样","了","的","是","我","有","和","把","让","是否","要","一个","how","can","the","a","an","of","my","is","where","for","to","do","i","with","in","on"]
        if !stop.contains(token) && (!chinese || token.range(of: "\\p{Han}",options:.regularExpression) != nil) { add(token) }
        return true
    }
    let norm = sqrt(values.reduce(Float(0)) { $0 + $1 * $1 })
    guard norm.isFinite && norm > 0 else { return nil }
    for i in values.indices { values[i] /= norm }
    return (chinese ? "zh:" : "en:") + values.withUnsafeBytes { Data($0).base64EncodedString() }
}
let output = Response(fingerprint: fingerprint, vectors: request.texts.map { text in
    autoreleasepool { encode(String(text.prefix(1600))) }
})
FileHandle.standardOutput.write(try JSONEncoder().encode(output))
