package com.github.topcoder520.notenative;

import androidx.core.content.FileProvider;

/**
 * Dedicated provider class for the NoteNative authority. Using the shared
 * androidx FileProvider class directly alongside Cordova's core provider makes
 * the manifest merger/system treat the two authorities as the same provider.
 */
public class NoteNativeFileProvider extends FileProvider {
}
