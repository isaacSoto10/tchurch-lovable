import XCTest
import UIKit
import JavaScriptCore
import WebKit
@testable import Tchurch

final class SceneManifestTests: XCTestCase {
    @MainActor
    func testProductionAppDeclaresSingleMainStoryboardScene() async throws {
        var scene: UIWindowScene?
        for _ in 0..<30 {
            scene = UIApplication.shared.connectedScenes
                .compactMap { $0 as? UIWindowScene }
                .first(where: { $0.windows.contains(where: { $0.rootViewController != nil }) })
            if scene != nil { break }
            try await Task.sleep(nanoseconds: 100_000_000)
        }

        let windowScene = try XCTUnwrap(scene, "The hosted production app did not connect a UIWindowScene")
        let window = try XCTUnwrap(
            windowScene.windows.first(where: { $0.rootViewController != nil }),
            "The production scene did not create its window"
        )
        let rootViewController = try XCTUnwrap(window.rootViewController)
        XCTAssertEqual(String(describing: type(of: rootViewController)), "TchurchBridgeViewController")
        XCTAssertIdentical(window.windowScene, windowScene)

        let appBundle = Bundle(for: type(of: rootViewController))
        XCTAssertEqual(appBundle.bundleIdentifier, "app.lovable.e5ddf50ff80d4eb7a86a937f7a9f8a62.tchurch")
        let manifest = try XCTUnwrap(
            appBundle.object(forInfoDictionaryKey: "UIApplicationSceneManifest") as? [String: Any]
        )

        XCTAssertEqual(manifest["UIApplicationSupportsMultipleScenes"] as? Bool, false)

        let configurations = try XCTUnwrap(
            manifest["UISceneConfigurations"] as? [String: Any]
        )
        let applicationScenes = try XCTUnwrap(
            configurations["UIWindowSceneSessionRoleApplication"] as? [[String: Any]]
        )
        let configuration = try XCTUnwrap(applicationScenes.first)

        XCTAssertEqual(configuration["UISceneStoryboardFile"] as? String, "Main")
        XCTAssertTrue((configuration["UISceneDelegateClassName"] as? String)?.hasSuffix(".SceneDelegate") == true)
    }
}

@MainActor
final class VoiceCaptureTests: XCTestCase {
    func testOnlyFirstPartyVoiceFrameInTheLibraryCanAsk() throws {
        let application = "tchurchapp://tchurchapp.com/#/app/biblioteca?view=voz"
        let recorder = "https://varonespodcast.com/tchurch/voz/"
        func allowed(_ app: String, _ frame: String) -> Bool {
            VoiceCaptureDelegate.isVoicePage(URL(string: app), frame: URL(string: frame))
        }

        XCTAssertTrue(allowed(application, recorder))
        for page in ["tchurchapp://tchurchapp.com/#/app/biblioteca?view=audio",
                     "tchurchapp://tchurchapp.com/#/app/services?view=voz",
                     "https://tchurchapp.com/#/app/biblioteca?view=voz",
                     "tchurchapp://example.invalid/#/app/biblioteca?view=voz"] {
            XCTAssertFalse(allowed(page, recorder))
        }
        for frame in ["https://varonespodcast.com/tchurch/biblia/", "https://varonespodcast.com:8080/tchurch/voz/",
                      "http://varonespodcast.com/tchurch/voz/", "https://varonespodcast.com.example.invalid/tchurch/voz/",
                      "https://example.invalid@varonespodcast.com/tchurch/voz/"] {
            XCTAssertFalse(allowed(application, frame))
        }
        XCTAssertFalse(VoiceCaptureDelegate.isVoicePage(nil, frame: nil))
    }

    func testVoiceTapMustBeTrustedFreshVisibleAndSingleUse() throws {
        let context = try XCTUnwrap(JSContext())
        let delegate = VoiceCaptureDelegate(original: EmptyUI())
        context.evaluateScript("""
            const listeners = {};
            let ms = 10;
            let matched = true;
            const document = {hidden:false};
            const performance = {now:()=>ms};
            const window = {top:{},addEventListener:(event, callback)=>listeners[event]=callback};
            const location = {origin:"https://varonespodcast.com",pathname:"/tchurch/voz/"};
            class Element { closest(selector) { return selector === "#voice-record" && matched; } }
            function tap(trusted) { listeners.click({isTrusted:trusted,target:new Element()}); }
            """)
        context.evaluateScript(delegate.voiceTap.source)
        func consume(_ setup: String) -> Bool {
            context.evaluateScript(setup)
            return context.evaluateScript(VoiceCaptureDelegate.consumeVoiceTap).toBool()
        }

        XCTAssertFalse(consume(""))
        XCTAssertFalse(consume("tap(false)"))
        XCTAssertFalse(consume("matched=false;tap(true)"))
        XCTAssertFalse(consume("matched=true;tap(true);ms+=3000"))
        XCTAssertFalse(consume("document.hidden=true;tap(true)"))
        XCTAssertTrue(consume("document.hidden=false;tap(true);ms+=100"))
        XCTAssertFalse(consume(""))
        XCTAssertNil(context.exception)
    }

    func testInstalledDelegatePreservesExistingWebViewCallbacks() throws {
        let root = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows).compactMap(\.rootViewController).first
        let controller = try XCTUnwrap(root as? TchurchBridgeViewController)
        let delegate = try XCTUnwrap(controller.webView?.uiDelegate as? VoiceCaptureDelegate)
        XCTAssertTrue(delegate.responds(to: #selector(WKUIDelegate.webView(_:runJavaScriptAlertPanelWithMessage:initiatedByFrame:completionHandler:))))
        let bundle = Bundle(for: type(of: controller))
        for language in ["es", "en"] {
            let path = try XCTUnwrap(bundle.path(forResource: language, ofType: "lproj"))
            let localized = try XCTUnwrap(Bundle(path: path))
            let label = localized.localizedString(forKey: "NSMicrophoneUsageDescription", value: nil, table: "InfoPlist")
            XCTAssertTrue(label.contains("VARONES"))
        }
    }

    private final class EmptyUI: NSObject, WKUIDelegate {}
}
