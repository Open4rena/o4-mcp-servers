import Contacts
import EventKit
import Foundation

public struct NativeBridge: Sendable {
    public init() {}

    public func permissionsStatus() -> [String: String] {
        [
            "calendar": eventStatusString(EKEventStore.authorizationStatus(for: .event)),
            "reminders": eventStatusString(EKEventStore.authorizationStatus(for: .reminder)),
            "contacts": contactsStatusString(CNContactStore.authorizationStatus(for: .contacts)),
        ]
    }

    public func listCalendars() throws -> [[String: Any]] {
        let store = EKEventStore()
        try requireCalendarAccess(store)
        return store.calendars(for: .event).map { cal in
            [
                "id": cal.calendarIdentifier,
                "title": cal.title,
                "source": cal.source.title,
                "allows_modifications": cal.allowsContentModifications,
            ]
        }
    }

    public func listEvents(startISO: String?, endISO: String?, limit: Int) throws -> [[String: Any]] {
        let store = EKEventStore()
        try requireCalendarAccess(store)
        let formatter = ISO8601DateFormatter()
        let start = startISO.flatMap { formatter.date(from: $0) } ?? Date()
        let end = endISO.flatMap { formatter.date(from: $0) } ?? start.addingTimeInterval(7 * 86_400)
        let predicate = store.predicateForEvents(withStart: start, end: end, calendars: nil)
        let events = store.events(matching: predicate)
            .sorted { $0.startDate < $1.startDate }
            .prefix(max(1, min(limit, 100)))
        return events.map { ev in
            var dict: [String: Any] = [
                "id": ev.eventIdentifier ?? "",
                "title": ev.title ?? "",
                "calendar": ev.calendar.title,
                "start": formatter.string(from: ev.startDate),
                "end": formatter.string(from: ev.endDate),
                "all_day": ev.isAllDay,
            ]
            if let loc = ev.location, !loc.isEmpty { dict["location"] = loc }
            if let notes = ev.notes, !notes.isEmpty { dict["notes"] = notes }
            return dict
        }
    }

    public func createEvent(title: String, startISO: String, endISO: String, location: String?, notes: String?) throws -> [String: Any] {
        let store = EKEventStore()
        try requireCalendarAccess(store)
        let formatter = ISO8601DateFormatter()
        guard let start = formatter.date(from: startISO), let end = formatter.date(from: endISO) else {
            throw BridgeError.invalidInput("start_iso and end_iso must be valid ISO-8601 timestamps.")
        }
        let event = EKEvent(eventStore: store)
        event.title = title
        event.startDate = start
        event.endDate = end
        event.location = location
        event.notes = notes
        event.calendar = store.defaultCalendarForNewEvents
        try store.save(event, span: .thisEvent)
        return [
            "id": event.eventIdentifier ?? "",
            "title": event.title ?? title,
            "start": formatter.string(from: event.startDate),
            "end": formatter.string(from: event.endDate),
        ]
    }

    public func listReminderLists() throws -> [[String: Any]] {
        let store = EKEventStore()
        try requireRemindersAccess(store)
        return store.calendars(for: .reminder).map { cal in
            [
                "id": cal.calendarIdentifier,
                "title": cal.title,
                "source": cal.source.title,
            ]
        }
    }

    public func listReminders(includeCompleted: Bool, limit: Int) throws -> [[String: Any]] {
        let store = EKEventStore()
        try requireRemindersAccess(store)
        let predicate = store.predicateForReminders(in: nil)
        let box = ReminderBox()
        let sem = DispatchSemaphore(value: 0)
        store.fetchReminders(matching: predicate) { fetched in
            let items = (fetched ?? []).filter { includeCompleted || !$0.isCompleted }
            let formatter = ISO8601DateFormatter()
            let mapped: [[String: Any]] = items.prefix(max(1, min(limit, 100))).map { r in
                var dict: [String: Any] = [
                    "id": r.calendarItemIdentifier,
                    "title": r.title ?? "",
                    "list": r.calendar.title,
                    "completed": r.isCompleted,
                    "priority": r.priority,
                ]
                if let due = r.dueDateComponents?.date {
                    dict["due"] = formatter.string(from: due)
                }
                return dict
            }
            box.set(mapped)
            sem.signal()
        }
        _ = sem.wait(timeout: .now() + 10)
        return box.get()
    }

    public func createReminder(title: String, notes: String?, dueISO: String?) throws -> [String: Any] {
        let store = EKEventStore()
        try requireRemindersAccess(store)
        let reminder = EKReminder(eventStore: store)
        reminder.title = title
        reminder.notes = notes
        reminder.calendar = store.defaultCalendarForNewReminders()
        if let dueISO, let date = ISO8601DateFormatter().date(from: dueISO) {
            reminder.dueDateComponents = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: date)
        }
        try store.save(reminder, commit: true)
        return [
            "id": reminder.calendarItemIdentifier,
            "title": reminder.title ?? title,
        ]
    }

    public func completeReminder(id: String) throws -> [String: Any] {
        let store = EKEventStore()
        try requireRemindersAccess(store)
        guard let item = store.calendarItem(withIdentifier: id) as? EKReminder else {
            throw BridgeError.notFound("Reminder '\(id)' not found.")
        }
        item.isCompleted = true
        item.completionDate = Date()
        try store.save(item, commit: true)
        return ["id": item.calendarItemIdentifier, "completed": true]
    }

    public func searchContacts(query: String, limit: Int) throws -> [[String: Any]] {
        let store = CNContactStore()
        let status = CNContactStore.authorizationStatus(for: .contacts)
        guard status == .authorized else {
            throw BridgeError.permissionDenied(
                "Contacts access is \(contactsStatusString(status)). Grant access in System Settings > Privacy & Security > Contacts."
            )
        }
        let keys: [CNKeyDescriptor] = [
            CNContactGivenNameKey as CNKeyDescriptor,
            CNContactFamilyNameKey as CNKeyDescriptor,
            CNContactOrganizationNameKey as CNKeyDescriptor,
            CNContactEmailAddressesKey as CNKeyDescriptor,
            CNContactPhoneNumbersKey as CNKeyDescriptor,
        ]
        let predicate = CNContact.predicateForContacts(matchingName: query)
        let contacts = try store.unifiedContacts(matching: predicate, keysToFetch: keys)
        return contacts.prefix(max(1, min(limit, 50))).map { c in
            [
                "name": "\(c.givenName) \(c.familyName)".trimmingCharacters(in: .whitespaces),
                "organization": c.organizationName,
                "emails": c.emailAddresses.map { $0.value as String },
                "phones": c.phoneNumbers.map { $0.value.stringValue },
            ]
        }
    }

    private func requireCalendarAccess(_ store: EKEventStore) throws {
        let status = EKEventStore.authorizationStatus(for: .event)
        if status == .fullAccess { return }
        if status == .notDetermined {
            let box = BoolBox()
            let sem = DispatchSemaphore(value: 0)
            store.requestFullAccessToEvents { granted, _ in
                box.set(granted)
                sem.signal()
            }
            _ = sem.wait(timeout: .now() + 15)
            if box.get() { return }
        }
        throw BridgeError.permissionDenied(
            "Calendar access is \(eventStatusString(EKEventStore.authorizationStatus(for: .event))). Grant access in System Settings > Privacy & Security > Calendars."
        )
    }

    private func requireRemindersAccess(_ store: EKEventStore) throws {
        let status = EKEventStore.authorizationStatus(for: .reminder)
        if status == .fullAccess { return }
        if status == .notDetermined {
            let box = BoolBox()
            let sem = DispatchSemaphore(value: 0)
            store.requestFullAccessToReminders { granted, _ in
                box.set(granted)
                sem.signal()
            }
            _ = sem.wait(timeout: .now() + 15)
            if box.get() { return }
        }
        throw BridgeError.permissionDenied(
            "Reminders access is \(eventStatusString(EKEventStore.authorizationStatus(for: .reminder))). Grant access in System Settings > Privacy & Security > Reminders."
        )
    }

    private func eventStatusString(_ status: EKAuthorizationStatus) -> String {
        switch status {
        case .notDetermined: return "not_determined"
        case .restricted: return "restricted"
        case .denied: return "denied"
        case .fullAccess: return "full_access"
        case .writeOnly: return "write_only"
        @unknown default: return "unknown"
        }
    }

    private func contactsStatusString(_ status: CNAuthorizationStatus) -> String {
        switch status {
        case .notDetermined: return "not_determined"
        case .restricted: return "restricted"
        case .denied: return "denied"
        case .authorized: return "authorized"
        case .limited: return "limited"
        @unknown default: return "unknown"
        }
    }
}

public enum BridgeError: LocalizedError {
    case permissionDenied(String)
    case invalidInput(String)
    case notFound(String)

    public var errorDescription: String? {
        switch self {
        case .permissionDenied(let msg), .invalidInput(let msg), .notFound(let msg):
            return msg
        }
    }
}

private final class BoolBox: @unchecked Sendable {
    private let lock = NSLock()
    private var value = false
    func set(_ v: Bool) { lock.lock(); value = v; lock.unlock() }
    func get() -> Bool { lock.lock(); defer { lock.unlock() }; return value }
}

private final class ReminderBox: @unchecked Sendable {
    private let lock = NSLock()
    private var value: [[String: Any]] = []
    func set(_ v: [[String: Any]]) { lock.lock(); value = v; lock.unlock() }
    func get() -> [[String: Any]] { lock.lock(); defer { lock.unlock() }; return value }
}
