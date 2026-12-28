import Foundation
import O4McpMacosCore

let server = McpServer()
while let line = readLine(strippingNewline: true) {
    let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed.isEmpty { continue }
    if let out = server.handleLine(trimmed) {
        print(out)
        fflush(stdout)
    }
}
