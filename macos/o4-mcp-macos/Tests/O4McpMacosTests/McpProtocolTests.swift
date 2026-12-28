import Foundation
import Testing
@testable import O4McpMacosCore

@Test func initializeAndToolsListRespond() {
    let server = McpServer()
    let initResp = server.handleObject(["jsonrpc": "2.0", "id": 1, "method": "initialize", "params": [:]])
    let initResult = initResp?["result"] as? [String: Any]
    let info = initResult?["serverInfo"] as? [String: Any]
    #expect(info?["name"] as? String == "o4-mcp-macos")

    let listResp = server.handleObject(["jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": [:]])
    let listResult = listResp?["result"] as? [String: Any]
    let tools = listResult?["tools"] as? [[String: Any]]
    #expect((tools?.count ?? 0) >= 9)
}

@Test func pingAndUnknownMethodWork() {
    let server = McpServer()
    let pingResp = server.handleObject(["jsonrpc": "2.0", "id": 3, "method": "ping"])
    #expect(pingResp?["result"] != nil)

    let unknownResp = server.handleObject(["jsonrpc": "2.0", "id": 4, "method": "does/notExist"])
    let err = unknownResp?["error"] as? [String: Any]
    #expect(err?["code"] as? Int == -32601)
}

@Test func permissionsStatusReturnsAllThreeStores() {
    let server = McpServer()
    let resp = server.handleObject([
        "jsonrpc": "2.0",
        "id": 5,
        "method": "tools/call",
        "params": ["name": "permissions_status", "arguments": [:]],
    ])
    let result = resp?["result"] as? [String: Any]
    #expect(result?["isError"] as? Bool == false)
    let content = result?["content"] as? [[String: Any]]
    let text = content?.first?["text"] as? String ?? ""
    #expect(text.contains("calendar"))
    #expect(text.contains("reminders"))
    #expect(text.contains("contacts"))
}
