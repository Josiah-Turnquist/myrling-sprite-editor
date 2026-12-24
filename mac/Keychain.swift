import Foundation
import Security

// One secret in the login keychain, where the rest of the Mac keeps its passwords. The
// page used to hold the key itself, as plain text in its own storage.
struct KeychainKey {
  let service: String
  private struct Trouble: LocalizedError { let status: OSStatus
    var errorDescription: String? { "The Keychain said: " + ((SecCopyErrorMessageString(status, nil) as String?) ?? "error \(status)") } }
  private var item: [CFString: Any] { [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: "api-key"] }

  // asks only whether it is there, not for the key, which is what macOS might ask about
  func there() throws -> Bool {
    let status = SecItemCopyMatching(item as CFDictionary, nil)
    if status == errSecItemNotFound { return false }
    guard status == errSecSuccess else { throw Trouble(status: status) }
    return true
  }
  func get() throws -> String? {
    var out: CFTypeRef?
    let status = SecItemCopyMatching(item.merging([kSecReturnData: true]) { $1 } as CFDictionary, &out)
    if status == errSecItemNotFound { return nil }
    guard status == errSecSuccess, let data = out as? Data else { throw Trouble(status: status) }
    return String(data: data, encoding: .utf8)
  }
  func set(_ key: String) throws {
    let data = Data(key.utf8)
    var status = SecItemUpdate(item as CFDictionary, [kSecValueData: data] as CFDictionary)
    if status == errSecItemNotFound {
      status = SecItemAdd(item.merging([kSecValueData: data, kSecAttrLabel: "Myrling: PixelLab key"]) { $1 } as CFDictionary, nil)
    }
    guard status == errSecSuccess else { throw Trouble(status: status) }
  }
  func forget() throws {
    let status = SecItemDelete(item as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { throw Trouble(status: status) }
  }
}
