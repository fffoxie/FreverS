package android.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.View;
import android.view.Window;

public class Activity extends Context {
    public static final int MODE_PRIVATE = 0;
    protected void onCreate(Bundle savedInstanceState) {}
    public void onBackPressed() {}
    public void setContentView(View view) {}
    public Window getWindow() { return new Window(); }
    public void runOnUiThread(Runnable action) {}
    public void startActivity(Intent intent) {}
    public SharedPreferences getSharedPreferences(String name, int mode) { return null; }
    public Object getSystemService(String name) { return null; }
}
