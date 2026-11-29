package android.app;

import android.net.Uri;

public class DownloadManager {
    public long enqueue(Request request) { return 0L; }
    public static class Request {
        public static final int VISIBILITY_VISIBLE_NOTIFY_COMPLETED = 1;
        public Request(Uri uri) {}
        public Request setMimeType(String mimeType) { return this; }
        public Request setTitle(CharSequence title) { return this; }
        public Request setDescription(CharSequence description) { return this; }
        public Request setNotificationVisibility(int visibility) { return this; }
        public Request setDestinationInExternalPublicDir(String dirType, String subPath) { return this; }
    }
}
