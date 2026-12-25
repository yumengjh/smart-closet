import UIKit
import Capacitor
import WebKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = ShellViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

/// 给网页留一块固定的区域：上沿在状态栏下方，下沿到屏幕底，键盘弹出时收到键盘上方。
///
/// 不直接拿 CAPBridgeViewController 当根视图：那样 WebView 就是窗口的根视图，状态栏插件挪动它之后，
/// 系统随时会把它撑回全屏，网页以为的高度与实际不一致，固定在底部的导航会跟着滚动，弹层下面露出空白。
final class ShellViewController: UIViewController {
    private let bridgeController = CAPBridgeViewController()
    private var keyboardFrame: CGRect?
    private var themeObservation: NSKeyValueObservation?

    override var childForStatusBarStyle: UIViewController? { bridgeController }
    override var childForStatusBarHidden: UIViewController? { bridgeController }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 250 / 255, green: 250 / 255, blue: 249 / 255, alpha: 1)
        addChild(bridgeController)
        view.addSubview(bridgeController.view)
        bridgeController.didMove(toParent: self)

        guard let webView = bridgeController.webView else { return }
        // 状态栏后面的底色跟随网页的 theme-color（stores/theme.ts）。
        themeObservation = webView.observe(\.themeColor, options: [.initial, .new]) { [weak self] webView, _ in
            if let color = webView.themeColor { self?.view.backgroundColor = color }
        }
        // 键盘由这里让位；不让 WebView 自己再调整一次可视区域（与 Capacitor 键盘插件的做法相同）。
        let center = NotificationCenter.default
        for name in [UIResponder.keyboardWillShowNotification, UIResponder.keyboardWillHideNotification,
                     UIResponder.keyboardWillChangeFrameNotification, UIResponder.keyboardDidChangeFrameNotification] {
            center.removeObserver(webView, name: name, object: nil)
        }
        center.addObserver(self, selector: #selector(keyboardWillChange), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
        center.addObserver(self, selector: #selector(keyboardWillHide), name: UIResponder.keyboardWillHideNotification, object: nil)
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        layoutWeb()
    }

    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        layoutWeb()
    }

    override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
        super.viewWillTransition(to: size, with: coordinator)
        // 状态栏插件在转屏 0.1 秒后会把 WebView 设成全屏，紧跟着改回来。
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in self?.layoutWeb() }
    }

    private func layoutWeb() {
        let top = view.safeAreaInsets.top
        var bottom = view.bounds.maxY
        if let keyboardFrame {
            let covered = view.convert(keyboardFrame, from: nil).intersection(view.bounds)
            // 只为贴底的键盘让位；iPad 的悬浮键盘不算。
            if !covered.isEmpty, covered.maxY >= view.bounds.maxY - 1 { bottom = covered.minY }
        }
        let frame = CGRect(x: 0, y: top, width: view.bounds.width, height: max(0, bottom - top))
        if bridgeController.view.frame != frame { bridgeController.view.frame = frame }
    }

    @objc private func keyboardWillChange(_ notification: Notification) {
        keyboardFrame = (notification.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue
        animate(with: notification)
    }

    @objc private func keyboardWillHide(_ notification: Notification) {
        keyboardFrame = nil
        animate(with: notification)
    }

    private func animate(with notification: Notification) {
        let duration = notification.userInfo?[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double ?? 0.25
        let curve = notification.userInfo?[UIResponder.keyboardAnimationCurveUserInfoKey] as? UInt ?? 7
        UIView.animate(withDuration: duration, delay: 0, options: UIView.AnimationOptions(rawValue: curve << 16)) { self.layoutWeb() }
    }
}
