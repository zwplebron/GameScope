import Foundation
import Security

// One binding per Mac user. Never pass the session in process arguments.
let query: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "GameScope Nintendo Switch",
    kSecAttrAccount as String: "parental-controls"
]
let action = CommandLine.arguments.last
if action == "save" {
    let data = FileHandle.standardInput.readDataToEndOfFile()
    guard !data.isEmpty && data.count < 32768 else { exit(1) }
    let values = [kSecValueData as String: data]
    let status = SecItemAdd(query.merging(values) { _, new in new } as CFDictionary, nil)
    if status == errSecDuplicateItem {
        guard SecItemUpdate(query as CFDictionary, values as CFDictionary) == errSecSuccess else { exit(1) }
    } else if status != errSecSuccess { exit(1) }
} else if action == "load" && isatty(STDOUT_FILENO) == 0 {
    var search = query
    search[kSecReturnData as String] = true
    var item: CFTypeRef?
    let status = SecItemCopyMatching(search as CFDictionary, &item)
    if status == errSecItemNotFound { exit(0) }
    guard status == errSecSuccess, let data = item as? Data else { exit(1) }
    FileHandle.standardOutput.write(data)
} else { exit(1) }
