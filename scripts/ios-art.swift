import AppKit
let root = CommandLine.arguments[1]
let logo = NSImage(contentsOfFile: root + "/public/yuda-logo.png")!.cgImage(forProposedRect: nil, context: nil, hints: nil)!
func draw(_ size: Int, _ width: CGFloat, _ rgb: [CGFloat], _ path: String) {
  let c = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
  c.interpolationQuality = .high
  c.setFillColor(CGColor(srgbRed: rgb[0]/255, green: rgb[1]/255, blue: rgb[2]/255, alpha: 1)); c.fill(CGRect(x: 0, y: 0, width: size, height: size))
  let h = width * CGFloat(logo.height) / CGFloat(logo.width), s = CGFloat(size)
  c.draw(logo, in: CGRect(x: (s - width) / 2, y: (s - h) / 2, width: width, height: h))
  try! NSBitmapImageRep(cgImage: c.makeImage()!).representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: path))
}
let a = root + "/ios/App/App/Assets.xcassets/"
draw(1024, 800, [248, 250, 252], a + "AppIcon.appiconset/AppIcon-512@2x.png")
for n in ["", "-1", "-2"] { draw(2732, 440, [250, 250, 249], a + "Splash.imageset/splash-2732x2732\(n).png") }
