package com.smartcloset.yuda;

import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.List;

/**
 * 网页够不着的两件小事。
 * 一、分享进来的图片（SharedImages）：复制好后派发 sharedImages，网页没准备好时保留到它来监听。
 * 二、状态栏与导航条后面的底色。Android 15 起系统强制内容铺满全屏，setStatusBarColor 不再生效；
 * Capacitor 会给窗口让出这两条的位置，露出来的就是窗口背景，这里让它跟随应用的深浅主题。
 */
@CapacitorPlugin(name = "YudaShell")
public class ShellPlugin extends Plugin {

    @Override
    public void load() {
        SharedImages.clear(getContext());
        receive(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        receive(intent);
    }

    private void receive(Intent intent) {
        if (!SharedImages.isShare(intent)) return;
        List<Uri> uris = SharedImages.uris(intent);
        // 转屏等重建会再拿到同一个 intent，标记成已处理。
        intent.setAction(Intent.ACTION_MAIN);
        intent.removeExtra(Intent.EXTRA_STREAM);
        getBridge().execute(() -> {
            JSObject data = new JSObject();
            data.put("files", SharedImages.copy(getContext(), uris));
            notifyListeners("sharedImages", data, true);
        });
    }

    /** 网页取完图片后清掉缓存里的副本。 */
    @PluginMethod
    public void clearShared(PluginCall call) {
        SharedImages.clear(getContext());
        call.resolve();
    }

    @PluginMethod
    public void setBackground(PluginCall call) {
        final int color;
        try {
            color = Color.parseColor(call.getString("color", ""));
        } catch (IllegalArgumentException e) {
            call.reject("color 需要是 #rrggbb");
            return;
        }
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().getDecorView().setBackgroundColor(color);
            call.resolve();
        });
    }
}
