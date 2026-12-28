// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "o4-mcp-macos",
    platforms: [.macOS(.v14)],
    products: [
        .executable(name: "o4-mcp-macos", targets: ["o4-mcp-macos"]),
        .library(name: "O4McpMacosCore", targets: ["O4McpMacosCore"]),
    ],
    targets: [
        .target(
            name: "O4McpMacosCore",
            linkerSettings: [
                .linkedFramework("EventKit"),
                .linkedFramework("Contacts"),
            ]
        ),
        .executableTarget(
            name: "o4-mcp-macos",
            dependencies: ["O4McpMacosCore"]
        ),
        .testTarget(
            name: "O4McpMacosTests",
            dependencies: ["O4McpMacosCore"]
        ),
    ]
)
