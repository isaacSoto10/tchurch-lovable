import Capacitor
import WebKit

@objc(TchurchBridgeViewController)
final class TchurchBridgeViewController: CAPBridgeViewController {
    private var captureDelegate: VoiceCaptureDelegate?

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(PresentationHardwarePlugin())
        bridge?.registerPluginInstance(StudioLANClientPlugin())
        bridge?.registerPluginInstance(MobileSessionVaultPlugin())

        guard let webView, let original = webView.uiDelegate else { return }
        let delegate = VoiceCaptureDelegate(original: original)
        webView.configuration.userContentController.addUserScript(delegate.voiceTap)
        captureDelegate = delegate
        webView.uiDelegate = delegate
    }
}

// Restrict microphone access without replacing Capacitor's camera, dialogs or popup handling.
final class VoiceCaptureDelegate: NSObject, WKUIDelegate {
    private let original: WKUIDelegate
    private let world = WKContentWorld.world(name: "TchurchVoice")

    init(original: WKUIDelegate) {
        self.original = original
    }

    override func responds(to selector: Selector!) -> Bool {
        super.responds(to: selector) || original.responds(to: selector)
    }

    override func forwardingTarget(for selector: Selector!) -> Any? {
        original.responds(to: selector) ? original : super.forwardingTarget(for: selector)
    }

    // The isolated world prevents page scripts from setting the authorization timestamp.
    var voiceTap: WKUserScript {
        WKUserScript(source: """
            if (window !== window.top && location.origin === 'https://varonespodcast.com' &&
                location.pathname === '/tchurch/voz/') {
                window.addEventListener('click', event => {
                    if (event.isTrusted && event.target instanceof Element && event.target.closest('#voice-record')) {
                        window.voiceTapAt = performance.now();
                    }
                }, true);
            }
            """, injectionTime: .atDocumentStart, forMainFrameOnly: false, in: world)
    }

    static let consumeVoiceTap = """
        (() => {
            const elapsed = performance.now() - window.voiceTapAt;
            delete window.voiceTapAt;
            return elapsed >= 0 && elapsed <= 2500 && !document.hidden;
        })()
        """

    static func isVoicePage(_ page: URL?, frame: URL?) -> Bool {
        guard let page, page.scheme == "tchurchapp", page.host == "tchurchapp.com",
              page.port == nil, page.user == nil, page.password == nil,
              page.path.isEmpty || page.path == "/",
              let route = page.fragment.flatMap({ URLComponents(string: $0) }),
              route.path == "/app/biblioteca",
              route.queryItems?.first(where: { $0.name == "view" })?.value == "voz",
              let frame, frame.scheme == "https", frame.host == "varonespodcast.com",
              frame.port == nil || frame.port == 443, frame.user == nil, frame.password == nil,
              frame.path == "/tchurch/voz" || frame.path == "/tchurch/voz/" else { return false }
        return true
    }

    private func isVoiceOrigin(_ origin: WKSecurityOrigin) -> Bool {
        origin.protocol == "https" && origin.host == "varonespodcast.com" && [0, 443].contains(origin.port)
    }

    func webView(
        _ webView: WKWebView,
        requestMediaCapturePermissionFor origin: WKSecurityOrigin,
        initiatedByFrame frame: WKFrameInfo,
        type: WKMediaCaptureType,
        decisionHandler: @escaping (WKPermissionDecision) -> Void
    ) {
        if type == .camera {
            if original.webView?(webView, requestMediaCapturePermissionFor: origin, initiatedByFrame: frame,
                                 type: type, decisionHandler: decisionHandler) == nil {
                decisionHandler(.prompt)
            }
            return
        }

        guard type == .microphone, !frame.isMainFrame, isVoiceOrigin(frame.securityOrigin),
              isVoiceOrigin(origin) || (origin.protocol == "tchurchapp" && origin.host == "tchurchapp.com" && origin.port == 0),
              Self.isVoicePage(webView.url, frame: frame.request.url) else {
            return decisionHandler(.deny)
        }

        webView.evaluateJavaScript(Self.consumeVoiceTap, in: frame, in: world) { [weak webView] result in
            guard case let .success(value) = result, value as? Bool == true,
                  Self.isVoicePage(webView?.url, frame: frame.request.url) else {
                return decisionHandler(.deny)
            }
            decisionHandler(.prompt)
        }
    }
}
