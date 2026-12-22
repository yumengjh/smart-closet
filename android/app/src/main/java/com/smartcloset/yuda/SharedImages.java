package com.smartcloset.yuda;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.webkit.MimeTypeMap;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** 从别的应用分享来的图片：复制到自己的缓存目录，等网页取走。张数与网页版收件箱（public/sw.js）一致。 */
final class SharedImages {

    private static final int LIMIT = 9;
    private static final long MAX_BYTES = 30L * 1024 * 1024;

    private SharedImages() {}

    static boolean isShare(Intent intent) {
        if (intent == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        String type = intent.getType();
        boolean send = Intent.ACTION_SEND.equals(intent.getAction()) || Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction());
        return send && type != null && type.startsWith("image/");
    }

    @SuppressWarnings("deprecation")
    static List<Uri> uris(Intent intent) {
        List<Uri> found = null;
        boolean typed = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU;
        if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
            found = typed ? intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri.class) : intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
        } else {
            Uri one = typed ? intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class) : intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (one != null) found = Collections.singletonList(one);
        }
        return found == null ? new ArrayList<>() : found.subList(0, Math.min(found.size(), LIMIT));
    }

    /** 只收别的应用给的 content:// 图片；file:// 和指回本应用的地址可能指向私有文件，一律不收。读不出的跳过。 */
    static JSArray copy(Context context, List<Uri> uris) {
        ContentResolver resolver = context.getContentResolver();
        File inbox = folder(context);
        JSArray files = new JSArray();
        for (Uri uri : uris) {
            String authority = uri.getAuthority();
            if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme()) || authority == null || authority.contains(context.getPackageName())) continue;
            File target = null;
            try {
                String type = resolver.getType(uri);
                if (type == null || !type.startsWith("image/")) continue;
                inbox.mkdirs();
                String extension = MimeTypeMap.getSingleton().getExtensionFromMimeType(type);
                target = File.createTempFile("shared-", "." + (extension == null ? "img" : extension), inbox);
                if (!save(resolver, uri, target)) throw new IOException("too large or unreadable");
                JSObject file = new JSObject();
                file.put("path", target.getAbsolutePath());
                file.put("type", type);
                file.put("name", target.getName());
                files.put(file);
            } catch (IOException | RuntimeException e) {
                Logger.warn("SharedImages", "skipped: " + e.getClass().getSimpleName());
                if (target != null) target.delete();
            }
        }
        return files;
    }

    private static boolean save(ContentResolver resolver, Uri uri, File target) throws IOException {
        try (InputStream in = resolver.openInputStream(uri); FileOutputStream out = new FileOutputStream(target)) {
            if (in == null) return false;
            byte[] buffer = new byte[64 * 1024];
            long total = 0;
            for (int read; (read = in.read(buffer)) > 0; ) {
                total += read;
                if (total > MAX_BYTES) return false;
                out.write(buffer, 0, read);
            }
            return total > 0;
        }
    }

    static void clear(Context context) {
        File[] files = folder(context).listFiles();
        if (files != null) for (File file : files) file.delete();
    }

    private static File folder(Context context) {
        return new File(context.getCacheDir(), "share-in");
    }
}
