import XCTest

/// 일정 목록에서 장소를 **끌어서** 순서를 바꾼다 — 순서 편집의 손잡이와, 편집 모드 밖의 길게 눌러 끌기 둘 다.
/// 합성 문서(가·나·다·라)를 쓰고, 저장은 메모리에서 revision을 올린다(`PlanReorderReviewHarness`).
final class PlanReorderUITests: XCTestCase {
    private func launch() -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--ios-review-ui", "--review-plan-reorder", "-AppleLanguages", "(ko)", "-AppleLocale", "ko_KR"]
        app.launch()
        expectState(app, "order=가장소,나장소,다장소,라장소; saves=0")
        XCTAssertTrue(row(app, "가장소").waitForExistence(timeout: 10))
        return app
    }

    /// 장소 줄. 줄은 `.accessibilityElement(children: .combine)`이라 이름이 label 안에 들어 있다.
    private func row(_ app: XCUIApplication, _ name: String) -> XCUIElement {
        app.collectionViews.firstMatch.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS %@ AND elementType != %d", name, XCUIElement.ElementType.staticText.rawValue))
            .firstMatch
    }

    private func expectState(_ app: XCUIApplication, _ label: String, timeout: TimeInterval = 10,
                             file: StaticString = #filePath, line: UInt = #line) {
        let state = app.staticTexts["reorderState"]
        XCTAssertTrue(state.waitForExistence(timeout: timeout), file: file, line: line)
        let match = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label == %@", label), object: state)
        if XCTWaiter.wait(for: [match], timeout: timeout) != .completed {
            capture(app, "reorder-state-mismatch")
            // 첨부는 CI에서 내려받기 어렵다 — 끌어 올린 줄·메뉴가 떠 있는지 로그에서 보이게 구조를 남긴다.
            print("REORDER-HIERARCHY-BEGIN\n\(app.debugDescription)\nREORDER-HIERARCHY-END")
            XCTFail("기대: \(label) / 실제: \(state.label)", file: file, line: line)
        }
    }

    private func capture(_ app: XCUIApplication, _ name: String) {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = name; shot.lifetime = .keepAlways; add(shot)
        let tree = XCTAttachment(string: app.debugDescription)
        tree.name = name + "-hierarchy"; tree.lifetime = .keepAlways; add(tree)
    }

    func testEditModeHandleDragMovesSpotAndSaves() {
        let app = launch()
        let toggle = app.buttons["순서 편집"]
        XCTAssertTrue(toggle.waitForExistence(timeout: 5))
        toggle.tap()
        XCTAssertTrue(app.buttons["완료"].waitForExistence(timeout: 5), "순서 편집에 들어가야 한다")
        capture(app, "reorder-edit-mode")

        // 손잡이는 줄의 오른쪽 끝이다. 라벨은 OS 언어마다 달라 좌표로 잡는다.
        let source = row(app, "가장소"), target = row(app, "다장소")
        let window = app.windows.firstMatch.frame
        let handleX = window.maxX - 30
        let from = app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: handleX, dy: source.frame.midY))
        let to = app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: handleX, dy: target.frame.maxY - 4))
        from.press(forDuration: 0.6, thenDragTo: to, withVelocity: .slow, thenHoldForDuration: 0.6)

        expectState(app, "order=나장소,다장소,가장소,라장소; saves=1")
        capture(app, "reorder-edit-mode-after")
    }

    /// 편집 모드 밖에서 줄을 길게 눌러 끈다. 한 번 통과가 우연이 아니도록 갔다가 되돌아온다.
    /// ⚠️ 탭 표면(`PlanSpotTapSurface`)이 터치를 직접 받던 동안에는 이 끌기가 시작되지 않거나 들쭉날쭉했다.
    func testLongPressDragMovesSpotWithoutEditMode() {
        let app = launch()
        longPressDrag(app, "가장소", below: "다장소")
        expectState(app, "order=나장소,다장소,가장소,라장소; saves=1")
        // 저장 뒤 아래쪽에 '순서를 바꿨어요 · 되돌리기' 토스트가 5초 뜬다 — 그 밑의 줄을 누르면 토스트가 받는다.
        let undo = app.buttons["되돌리기"]
        let gone = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: undo)
        XCTAssertEqual(XCTWaiter.wait(for: [gone], timeout: 10), .completed, "토스트가 사라져야 다음 줄을 누를 수 있다")
        // 두 번째도 아래로 끈다 — 위로 끌 때는 놓는 지점이 대상 줄의 어느 쪽이냐에 따라 그 줄 앞·뒤가 갈려
        // (2026-11-05 CI — 끌기는 됐는데 '나장소' 앞으로 들어갔다) 테스트가 좌표를 시험하게 된다.
        longPressDrag(app, "나장소", below: "가장소")
        expectState(app, "order=다장소,가장소,나장소,라장소; saves=2")
        XCTAssertFalse(app.textFields["spotEditorName"].exists, "끌기는 편집기를 열지 않는다")
        capture(app, "reorder-long-press-after")
    }

    /// 탭 판정을 셀로 옮겨도 줄을 누르면 편집기가 열린다.
    func testTapStillOpensTheEditor() {
        let app = launch()
        row(app, "나장소").tap()
        let name = app.textFields["spotEditorName"]
        XCTAssertTrue(name.waitForExistence(timeout: 5), "줄을 누르면 장소 편집기가 열려야 한다")
        XCTAssertEqual(name.value as? String, "나장소")
    }

    /// 길게 누르기는 끌기의 시작이지 탭이 아니다 — 끌지 않고 놓아도 편집기가 열리지 않고 순서도 그대로다.
    func testLongPressWithoutDragDoesNotOpenTheEditor() {
        let app = launch()
        row(app, "나장소").press(forDuration: 1.2)
        XCTAssertFalse(app.textFields["spotEditorName"].waitForExistence(timeout: 2), "길게 눌렀다 놓은 손은 탭이 아니다")
        expectState(app, "order=가장소,나장소,다장소,라장소; saves=0")
    }

    /// 줄의 할 일은 줄 끝 ⋯에 있다(컨텍스트 메뉴는 길게 누르기를 끌기와 다퉈 없앴다). ⋯는 편집기를 함께 열지 않는다.
    func testRowMenuOffersActionsWithoutOpeningTheEditor() {
        let app = launch()
        let more = app.buttons["나장소 더보기"]
        XCTAssertTrue(more.waitForExistence(timeout: 5))
        more.tap()
        XCTAssertTrue(app.buttons["날짜·위치 옮기기"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["여기에 추가 · 이 장소 뒤"].exists)
        XCTAssertFalse(app.textFields["spotEditorName"].exists, "⋯는 탭 판정 영역 밖이다")
    }

    /// 짧게 옆으로 끌다 놓은 손은 탭이 아니다 — 편집기를 열지 않는다(탭 표면이 있는 이유).
    func testShortSideDragDoesNotOpenTheEditor() {
        let app = launch()
        let target = row(app, "나장소")
        let from = target.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.5))
        let to = target.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.5)).withOffset(CGVector(dx: 40, dy: 0))
        from.press(forDuration: 0.05, thenDragTo: to)
        XCTAssertFalse(app.textFields["spotEditorName"].waitForExistence(timeout: 2))
        expectState(app, "order=가장소,나장소,다장소,라장소; saves=0")
    }

    private func longPressDrag(_ app: XCUIApplication, _ name: String, below targetName: String) {
        let source = row(app, name), target = row(app, targetName)
        XCTAssertTrue(source.waitForExistence(timeout: 5))
        let origin = app.coordinate(withNormalizedOffset: .zero)
        let from = origin.withOffset(CGVector(dx: source.frame.midX, dy: source.frame.midY))
        let to = origin.withOffset(CGVector(dx: source.frame.midX, dy: target.frame.minY + target.frame.height * 0.8))
        from.press(forDuration: 1.2, thenDragTo: to, withVelocity: .slow, thenHoldForDuration: 0.6)
    }
}
