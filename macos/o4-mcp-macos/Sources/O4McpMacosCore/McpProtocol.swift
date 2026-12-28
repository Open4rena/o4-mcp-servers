import Foundation

public struct McpServer: Sendable {
    private let bridge = NativeBridge()

    public init() {}

    public static func toolDefinitions() -> [[String: Any]] {
        [
        [
            "name": "permissions_status",
            "description": "Check macOS Calendar, Reminders, and Contacts authorization status.",
            "inputSchema": ["type": "object", "properties": [:]],
        ],
        [
            "name": "calendar_list_calendars",
            "description": "List native macOS Calendars via EventKit.",
            "inputSchema": ["type": "object", "properties": [:]],
        ],
        [
            "name": "calendar_list_events",
            "description": "List native macOS Calendar events in an ISO-8601 window.",
            "inputSchema": [
                "type": "object",
                "properties": [
                    "start_iso": ["type": "string"],
                    "end_iso": ["type": "string"],
                    "limit": ["type": "integer", "default": 25],
                ],
            ],
        ],
        [
            "name": "calendar_create_event",
            "description": "Create a native macOS Calendar event.",
            "inputSchema": [
                "type": "object",
                "properties": [
                    "title": ["type": "string"],
                    "start_iso": ["type": "string"],
                    "end_iso": ["type": "string"],
                    "location": ["type": "string"],
                    "notes": ["type": "string"],
                ],
                "required": ["title", "start_iso", "end_iso"],
            ],
        ],
        [
            "name": "reminders_list_lists",
            "description": "List native macOS Reminder lists.",
            "inputSchema": ["type": "object", "properties": [:]],
        ],
        [
            "name": "reminders_list_items",
            "description": "List macOS Reminders items.",
            "inputSchema": [
                "type": "object",
                "properties": [
                    "include_completed": ["type": "boolean", "default": false],
                    "limit": ["type": "integer", "default": 25],
                ],
            ],
        ],
        [
            "name": "reminders_create_item",
            "description": "Create a macOS Reminder item.",
            "inputSchema": [
                "type": "object",
                "properties": [
                    "title": ["type": "string"],
                    "notes": ["type": "string"],
                    "due_iso": ["type": "string"],
                ],
                "required": ["title"],
            ],
        ],
        [
            "name": "reminders_complete_item",
            "description": "Mark a macOS Reminder completed by identifier.",
            "inputSchema": [
                "type": "object",
                "properties": ["id": ["type": "string"]],
                "required": ["id"],
            ],
        ],
        [
            "name": "contacts_search",
            "description": "Search macOS Contacts by name.",
            "inputSchema": [
                "type": "object",
                "properties": [
                    "query": ["type": "string"],
                    "limit": ["type": "integer", "default": 20],
                ],
                "required": ["query"],
            ],
        ],
        ]
    }

    public func handleLine(_ line: String) -> String? {
        guard let data = line.data(using: .utf8),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        else {
            return serialize([
                "jsonrpc": "2.0",
                "id": NSNull(),
                "error": ["code": -32700, "message": "Parse error"],
            ])
        }
        guard let response = handleObject(json) else { return nil }
        return serialize(response)
    }

    public func handleObject(_ msg: [String: Any]) -> [String: Any]? {
        let method = msg["method"] as? String ?? ""
        let id = msg["id"] ?? NSNull()
        let params = msg["params"] as? [String: Any] ?? [:]

        switch method {
        case "notifications/initialized", "notifications/cancelled":
            return nil
        case "initialize":
            return [
                "jsonrpc": "2.0",
                "id": id,
                "result": [
                    "protocolVersion": "2024-11-05",
                    "capabilities": ["tools": [:]],
                    "serverInfo": ["name": "o4-mcp-macos", "version": "0.1.0"],
                ],
            ]
        case "ping":
            return ["jsonrpc": "2.0", "id": id, "result": [:]]
        case "tools/list":
            return ["jsonrpc": "2.0", "id": id, "result": ["tools": Self.toolDefinitions()]]
        case "tools/call":
            let name = params["name"] as? String ?? ""
            let args = params["arguments"] as? [String: Any] ?? [:]
            do {
                let payload = try callTool(name: name, args: args)
                let textData = try JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys])
                let text = String(data: textData, encoding: .utf8) ?? "{}"
                return [
                    "jsonrpc": "2.0",
                    "id": id,
                    "result": [
                        "content": [["type": "text", "text": text]],
                        "isError": false,
                    ],
                ]
            } catch {
                return [
                    "jsonrpc": "2.0",
                    "id": id,
                    "result": [
                        "content": [["type": "text", "text": error.localizedDescription]],
                        "isError": true,
                    ],
                ]
            }
        default:
            return [
                "jsonrpc": "2.0",
                "id": id,
                "error": ["code": -32601, "message": "Method not found: \(method)"],
            ]
        }
    }

    private func callTool(name: String, args: [String: Any]) throws -> Any {
        switch name {
        case "permissions_status":
            return bridge.permissionsStatus()
        case "calendar_list_calendars":
            return try bridge.listCalendars()
        case "calendar_list_events":
            return try bridge.listEvents(
                startISO: args["start_iso"] as? String,
                endISO: args["end_iso"] as? String,
                limit: args["limit"] as? Int ?? 25
            )
        case "calendar_create_event":
            guard let title = args["title"] as? String,
                  let startISO = args["start_iso"] as? String,
                  let endISO = args["end_iso"] as? String
            else {
                throw BridgeError.invalidInput("title, start_iso, and end_iso are required.")
            }
            return try bridge.createEvent(
                title: title,
                startISO: startISO,
                endISO: endISO,
                location: args["location"] as? String,
                notes: args["notes"] as? String
            )
        case "reminders_list_lists":
            return try bridge.listReminderLists()
        case "reminders_list_items":
            return try bridge.listReminders(
                includeCompleted: args["include_completed"] as? Bool ?? false,
                limit: args["limit"] as? Int ?? 25
            )
        case "reminders_create_item":
            guard let title = args["title"] as? String else {
                throw BridgeError.invalidInput("title is required.")
            }
            return try bridge.createReminder(
                title: title,
                notes: args["notes"] as? String,
                dueISO: args["due_iso"] as? String
            )
        case "reminders_complete_item":
            guard let id = args["id"] as? String else {
                throw BridgeError.invalidInput("id is required.")
            }
            return try bridge.completeReminder(id: id)
        case "contacts_search":
            guard let query = args["query"] as? String else {
                throw BridgeError.invalidInput("query is required.")
            }
            return try bridge.searchContacts(query: query, limit: args["limit"] as? Int ?? 20)
        default:
            throw BridgeError.invalidInput("Unknown tool: \(name)")
        }
    }

    private func serialize(_ object: [String: Any]) -> String? {
        guard let data = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]),
              let str = String(data: data, encoding: .utf8)
        else { return nil }
        return str
    }
}
