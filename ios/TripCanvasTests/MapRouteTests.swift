import XCTest
@testable import TripCanvas

/// 지도의 동선.
///
/// 서버가 그 구간의 경로를 조회해 뒀으면 **도로를 따라** 그리고, 아니면 두 점을 곧게 잇는다.
/// 여기서 지키는 것: 좌표 없는 장소는 선에서 빠지고 · 숙소 복귀는 따로(옅게) 그리고 ·
/// 조회된 경로가 있으면 그 점들을 쓰고 · 하나라도 직선이면 `routed`가 false다 ·
/// 그릴 것이 없으면 빈 배열이다.
final class MapRouteTests: XCTestCase {

    private func spot(_ name: String, _ lat: Double?, _ lng: Double?, path: String? = nil, from: GeoPoint? = nil) -> DayPlanSpot {
        DayPlanSpot(index: 0, name: name, city: "제주", category: nil,
                    location: lat.flatMap { la in lng.map { GeoPoint(lat: la, lng: $0) } },
                    etaMinutes: 540, fixed: false, conflict: false, bookedAtMinutes: nil,
                    waitMinutes: 0, stayMinutes: nil, status: "PLANNED",
                    participants: [], reunion: false,
                    incomingLeg: path != nil || from != nil ? DayPlanLeg(mode: "car", minutes: 10, distanceKm: 3, path: path, source: .routed, from: from) : nil)
    }

    private func day(_ spots: [DayPlanSpot], back: DayPlanBack? = nil, index: Int = 0, splits: [DayPlanSplit] = [],
                     carried: DayPlanCarriedStay? = nil) -> DayPlanDay {
        DayPlanDay(index: index, date: "2026-10-01", title: "", note: "", mode: "car", startMinutes: 540,
                   timeZone: "Asia/Seoul", carriedStay: carried, spots: spots, carPickups: [], carReturns: [],
                   back: back, spotsWithoutLocation: spots.filter { $0.location == nil }.count, splits: splits,
                   flight: nil,
                   totals: .init(distanceKm: 0, travelMinutes: 0, endMinutes: nil, overloaded: false,
                                 cost: .init(total: 0, parts: [])))
    }

    private let leg = DayPlanLeg(mode: "car", minutes: 10, distanceKm: 3, path: nil, source: .straightLineEstimate)

    /// 전날 숙소에서 출발하는 날 — 선은 그 숙소에서 시작하고, 그 자리에 번호 없는 출발점 표식이 선다.
    func testCarriedStayStartsTheRouteAndGetsItsOwnPin() throws {
        let hotel = GeoPoint(lat: 33.50, lng: 126.50)
        let first = GeoPoint(lat: 33.52, lng: 126.52)
        let d = day([spot("첫 장소", first.lat, first.lng, from: hotel)], index: 1,
                    carried: DayPlanCarriedStay(name: "호텔", location: hotel))
        XCTAssertEqual(d.mapRoutes.first?.points.first, hotel)
        let dayPins = [MapPin(id: "spot-0", title: "첫 장소", point: first, order: 1)]
        let pin = try XCTUnwrap(d.carriedStayPin(besides: dayPins))
        XCTAssertEqual(pin.kind, .carriedStay)
        XCTAssertEqual(pin.point, hotel)
        XCTAssertEqual(pin.title, "호텔")
        XCTAssertFalse(dayPins.contains { $0.id == pin.id })
        // 그날 일정에도 같은 숙소가 있으면 표식을 겹쳐 두지 않는다
        XCTAssertNil(d.carriedStayPin(besides: [MapPin(id: "spot-0", title: "호텔", point: hotel, order: 1)]))
        // 좌표 없는 숙소·이월 없는 날은 표식이 없다
        XCTAssertNil(day([], carried: DayPlanCarriedStay(name: "호텔", location: nil)).carriedStayPin(besides: []))
        XCTAssertNil(day([]).carriedStayPin(besides: []))
    }

    func testExplicitRoutesIncludeEveryBranchReunionAndReturnWithoutJoiningBranches() throws {
        let a = GeoPoint(lat: 33.5, lng: 126.5)
        let b = GeoPoint(lat: 33.6, lng: 126.6)
        let c = GeoPoint(lat: 33.7, lng: 126.7)
        let reunion = GeoPoint(lat: 33.8, lng: 126.8)
        let hotel = GeoPoint(lat: 33.9, lng: 126.9)
        var d = day([spot("출발", a.lat, a.lng), spot("가지 A", b.lat, b.lng, from: a),
                     spot("가지 B", c.lat, c.lng, from: a), spot("합류", reunion.lat, reunion.lng, from: b)])
        d.routes = [(a, b), (a, c), (b, reunion), (c, reunion), (reunion, hotel)].map {
            TripRouteLeg(from: $0.0, to: $0.1, mode: "car", path: nil, source: .straightLineEstimate)
        }
        let decoded = try JSONDecoder().decode(DayPlanDay.self, from: JSONEncoder().encode(d))
        XCTAssertEqual(decoded.mapRoutes.map(\.points), [[a, b], [a, c], [b, reunion], [c, reunion, hotel]])
        var old = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(d)) as? [String: Any])
        old.removeValue(forKey: "routes")
        let legacy = try JSONDecoder().decode(DayPlanDay.self, from: JSONSerialization.data(withJSONObject: old))
        XCTAssertNil(legacy.routes)
    }

    func testEveryAutomaticReturnIsDrawnSeparatelyAndFaintly() throws {
        let a = GeoPoint(lat: 33.5, lng: 126.5)
        let b = GeoPoint(lat: 33.6, lng: 126.6)
        let c = GeoPoint(lat: 33.7, lng: 126.7)
        let hotel = GeoPoint(lat: 33.8, lng: 126.8)
        let legs = [(a, b, false), (b, hotel, true), (a, c, false), (c, hotel, true)].map {
            TripRouteLeg(returning: $0.2 ? true : nil, from: $0.0, to: $0.1,
                         mode: "car", path: nil, source: .straightLineEstimate)
        }
        var d = day([])
        d.routes = legs
        let decoded = try JSONDecoder().decode(DayPlanDay.self, from: JSONEncoder().encode(d))
        XCTAssertEqual(decoded.mapRoutes.map(\.points), [[a, b], [b, hotel], [a, c], [c, hotel]])
        XCTAssertEqual(decoded.mapRoutes.map(\.synthetic), [false, true, false, true])
        XCTAssertEqual(Set(decoded.mapRoutes.map(\.id)).count, 4)
        let entire = TripRouteDay(index: 0, date: "2026-10-01", title: "", spots: [], legs: legs)
        XCTAssertEqual(entire.mapRoutes(colorIndex: 2).map(\.synthetic), [false, true, false, true])
        XCTAssertTrue(entire.mapRoutes(colorIndex: 2).allSatisfy { $0.colorIndex == 2 })
        let legacy = try JSONDecoder().decode(TripRouteLeg.self, from: Data(#"{"from":{"lat":1,"lng":2},"to":{"lat":3,"lng":4},"mode":"car","path":null,"source":"STRAIGHT_LINE_ESTIMATE"}"#.utf8))
        XCTAssertNil(legacy.returning)
    }

    func testParallelBranchesNeverCreateConnectionsBetweenBranches() {
        let a = GeoPoint(lat: 33.5, lng: 126.5)
        let b = GeoPoint(lat: 33.6, lng: 126.6)
        let c = GeoPoint(lat: 33.7, lng: 126.7)
        let reunion = GeoPoint(lat: 33.8, lng: 126.8)
        let split = DayPlanSplit(key: "split", from: 1, to: 3, branches: [
            .init(participants: ["a"], spotIndexes: [1]), .init(participants: ["b"], spotIndexes: [2])])
        let d = day([spot("출발", a.lat, a.lng), spot("가지 A", b.lat, b.lng, from: a),
                     spot("가지 B", c.lat, c.lng, from: a), spot("합류", reunion.lat, reunion.lng, from: b)], splits: [split])
        XCTAssertEqual(d.mapRoutes.map(\.points), [[a, b], [a, c], [b, reunion]])

        let entire = TripRouteDay(index: 0, date: "2026-10-01", title: "", spots: [], legs: [
            .init(from: a, to: b, mode: "walk", path: nil, source: .straightLineEstimate),
            .init(from: a, to: c, mode: "walk", path: nil, source: .straightLineEstimate),
            .init(from: b, to: reunion, mode: "walk", path: nil, source: .straightLineEstimate)])
        XCTAssertEqual(entire.mapRoutes(colorIndex: 2).map(\.points), [[a, b], [a, c], [b, reunion]])
    }

    func testConnectsLocatedSpotsInOrder() {
        let d = day([spot("공항", 33.51, 126.49), spot("호텔", 33.50, 126.53), spot("성산", 33.46, 126.94)])
        let routes = d.mapRoutes

        XCTAssertEqual(routes.count, 1)
        XCTAssertEqual(routes[0].points.count, 3)
        XCTAssertEqual(routes[0].points.first?.lat, 33.51, "목록 순서를 그대로 잇는다")
        XCTAssertFalse(routes[0].synthetic)
    }

    /// 좌표 없는 장소가 선을 끊지 않는다 — 건너뛰고 이어진다.
    func testSkipsSpotsWithoutCoordinates() {
        let d = day([spot("공항", 33.51, 126.49), spot("미정", nil, nil), spot("성산", 33.46, 126.94)])
        XCTAssertEqual(d.mapRoutes.first?.points.count, 2)
    }

    /// 숙소 복귀는 자동으로 이어 붙인 구간이라 **따로** 그린다 — 내가 넣은 이동과 구분한다.
    func testDrawsTheReturnLegSeparately() {
        let back = DayPlanBack(name: "제주호텔", location: GeoPoint(lat: 33.50, lng: 126.53), leg: leg)
        let d = day([spot("공항", 33.51, 126.49), spot("성산", 33.46, 126.94)], back: back)
        let routes = d.mapRoutes

        XCTAssertEqual(routes.count, 2)
        XCTAssertFalse(routes[0].synthetic)
        XCTAssertTrue(routes[1].synthetic, "복귀는 옅게 그리려고 표시를 단다")
        XCTAssertEqual(routes[1].points.count, 2, "마지막 장소 → 숙소")
        XCTAssertEqual(routes[1].points.first?.lat, 33.46, "마지막 장소에서 출발한다")
    }

    /// 마지막 날에는 서버가 복귀를 주지 않는다 — 떠나는 날이다.
    func testNoReturnLegWhenTheServerGivesNone() {
        let d = day([spot("공항", 33.51, 126.49), spot("성산", 33.46, 126.94)])
        XCTAssertEqual(d.mapRoutes.count, 1)
    }

    func testNothingToDrawIsEmpty() {
        XCTAssertTrue(day([]).mapRoutes.isEmpty, "장소가 없으면 선도 없다")
        XCTAssertTrue(day([spot("한 곳", 33.5, 126.5)]).mapRoutes.isEmpty, "한 점으로는 선이 안 된다")
        XCTAssertTrue(day([spot("미정", nil, nil), spot("미정2", nil, nil)]).mapRoutes.isEmpty)
    }

    /// 좌표가 하나뿐이어도 숙소 복귀는 그릴 수 있다(그 한 곳 → 숙소).
    func testReturnLegWorksWithASingleLocatedSpot() {
        let back = DayPlanBack(name: "호텔", location: GeoPoint(lat: 33.50, lng: 126.53), leg: leg)
        let routes = day([spot("한 곳", 33.46, 126.94)], back: back).mapRoutes
        XCTAssertEqual(routes.count, 1)
        XCTAssertTrue(routes[0].synthetic)
    }

    // ── 조회된 경로 ──

    /// `lib.js`가 인코딩한 도로 좌표열. 두 점 사이를 크게 돌아가는 길이다.
    static let detour = "o|okEoa`cWoqPo_h@nwH_af@nqP_yF"

    func testFollowsTheRoadWhenTheServerGivesAPath() throws {
        let d = day([spot("공항", 33.51, 126.49), spot("성산", 33.46, 126.94, path: Self.detour)])
        let route = try XCTUnwrap(d.mapRoutes.first)

        XCTAssertTrue(route.routed, "구간이 전부 조회됐다")
        XCTAssertEqual(route.points.count, 1 + Polyline.decode(Self.detour).count,
                       "첫 장소 + 도로 좌표열 — 도로를 따라 그린다")
        XCTAssertEqual(route.points.first?.lat, 33.51, "출발은 첫 장소다")
    }

    /// 한 구간만 조회됐으면 도로가 아니라고 말해야 한다 — 화면이 "일부는 직선"이라 알린다.
    func testMixedLegsAreNotCalledRouted() throws {
        let d = day([spot("공항", 33.51, 126.49),
                     spot("호텔", 33.50, 126.53, path: Self.detour),
                     spot("성산", 33.46, 126.94)])
        let route = try XCTUnwrap(d.mapRoutes.first)
        XCTAssertFalse(route.routed)
        XCTAssertEqual(route.points.last?.lat, 33.46, "마지막 장소로 끝난다")
    }

    /// 숙소 복귀도 경로가 있으면 도로를 따른다.
    func testReturnLegFollowsItsOwnPath() {
        let routedLeg = DayPlanLeg(mode: "car", minutes: 10, distanceKm: 3, path: Self.detour, source: .routed)
        let back = DayPlanBack(name: "제주호텔", location: GeoPoint(lat: 33.50, lng: 126.53), leg: routedLeg)
        let d = day([spot("공항", 33.51, 126.49), spot("성산", 33.46, 126.94)], back: back)
        let routes = d.mapRoutes

        XCTAssertEqual(routes.count, 2)
        XCTAssertTrue(routes[1].routed)
        XCTAssertEqual(routes[1].points.count, Polyline.decode(Self.detour).count)
        XCTAssertFalse(routes[0].routed, "장소 사이는 아직 직선이다")
    }
}

// MARK: - 여행 전체 동선
//
// 여기서 지키는 것: 일자 지도와 **같은 규칙**으로 그린다 · 날마다 색이 다르다 ·
// 번호는 그 날 안에서 매긴다(전체에 1..N을 매기면 14일차가 60번이 된다).

extension MapRouteTests {

    private func tripDay(_ index: Int, paths: [String?]) -> TripRouteDay {
        let points = [GeoPoint(lat: 33.51, lng: 126.49), GeoPoint(lat: 33.50, lng: 126.53),
                      GeoPoint(lat: 33.46, lng: 126.94)]
        let legs = paths.enumerated().map { offset, path in
            TripRouteLeg(from: points[offset], to: points[offset + 1], mode: "car",
                         path: path, source: path == nil ? .straightLineEstimate : .routed)
        }
        return TripRouteDay(
            index: index, date: "2026-10-0\(index + 1)", title: "Day \(index + 1)",
            spots: points.map { TripRouteDay.Spot(name: "장소", location: $0) }, legs: legs)
    }

    func testTripDayFollowsRoadsWhenPathsArePresent() throws {
        let day = tripDay(0, paths: [Self.detour, Self.detour])
        let route = try XCTUnwrap(day.mapRoutes(colorIndex: 0).first)

        XCTAssertTrue(route.routed)
        XCTAssertEqual(route.points.count, 1 + Polyline.decode(Self.detour).count * 2)
        XCTAssertEqual(route.colorIndex, 0)
    }

    func testTripDayIsNotRoutedWhenAnyLegIsStraight() throws {
        let day = tripDay(1, paths: [Self.detour, nil])
        let route = try XCTUnwrap(day.mapRoutes(colorIndex: 1).first)

        XCTAssertFalse(route.routed, "하나라도 직선이면 도로라고 하지 않는다")
        XCTAssertEqual(route.points.last?.lat, 33.46, "마지막 장소로 끝난다")
    }

    func testEachDayGetsItsOwnColour() {
        let a = tripDay(0, paths: [nil, nil]).mapRoutes(colorIndex: 0).first
        let b = tripDay(1, paths: [nil, nil]).mapRoutes(colorIndex: 1).first
        XCTAssertNotEqual(a?.colorIndex, b?.colorIndex)
        XCTAssertNotEqual(a?.id, b?.id, "선 id가 같으면 지도가 하나만 그린다")
    }

    /// 번호는 그 날 안에서 1부터 — 여행 전체로 매기면 뒷날 번호가 무의미해진다.
    func testPinNumbersRestartEachDay() {
        XCTAssertEqual(tripDay(3, paths: [nil, nil]).pins.map(\.order), [1, 2, 3])
    }

    func testNothingToDrawWhenADayHasNoLegs() {
        let empty = TripRouteDay(index: 0, date: "", title: "", spots: [], legs: [])
        XCTAssertTrue(empty.mapRoutes(colorIndex: 0).isEmpty)
    }
}
