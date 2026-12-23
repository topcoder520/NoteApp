var exec = require('cordova/exec');

var NoteNative = {
    prepareLegacyDatabase: function (success, error) {
        exec(success, error, 'NoteNative', 'prepareLegacyDatabase', []);
    },
    readFileBase64: function (uri, success, error) {
        exec(success, error, 'NoteNative', 'readFileBase64', [uri]);
    },
    importLegacyFile: function (options, success, error) {
        exec(success, error, 'NoteNative', 'importLegacyFile', [options || {}]);
    },
    isBiometricAvailable: function (options, success, error) {
        exec(success, error, 'NoteNative', 'isBiometricAvailable', [options || {}]);
    },
    biometricAuthenticate: function (options, success, error) {
        exec(success, error, 'NoteNative', 'biometricAuthenticate', [options || {}]);
    },
    setSecureDisplay: function (options, success, error) {
        exec(success, error, 'NoteNative', 'setSecureDisplay', [options || {}]);
    },
    copyText: function (text, success, error) {
        exec(success, error, 'NoteNative', 'copyText', [text]);
    },
    pasteText: function (success, error) {
        exec(success, error, 'NoteNative', 'pasteText', []);
    },
    clearClipboard: function (success, error) {
        exec(success, error, 'NoteNative', 'clearClipboard', []);
    },
    readLegacyOriginStorage: function (success, error) {
        exec(success, error, 'NoteNative', 'readLegacyOriginStorage', []);
    },
    pickFiles: function (options, success, error) {
        exec(success, error, 'NoteNative', 'pickFiles', [options || {}]);
    },
    pickLegacyFolderZip: function (options, success, error) {
        exec(success, error, 'NoteNative', 'pickLegacyFolderZip', [options || {}]);
    },
copyContentUriToCache: function (options, success, error) {
    exec(success, error, 'NoteNative', 'copyContentUriToCache', [options || {}]);
},
copyInternalBackupToCache: function (options, success, error) {
    exec(success, error, 'NoteNative', 'copyInternalBackupToCache', [options || {}]);
},
copyFileToDatabase: function (options, success, error) {
        exec(success, error, 'NoteNative', 'copyFileToDatabase', [options || {}]);
    },
    exportFile: function (options, success, error) {
        exec(success, error, 'NoteNative', 'exportFile', [options || {}]);
    },
    buildBackupArchive: function (options, success, error) {
        exec(success, error, 'NoteNative', 'buildBackupArchive', [options || {}]);
    },
    extractBackupMetadata: function (options, success, error) {
        exec(success, error, 'NoteNative', 'extractBackupMetadata', [options || {}]);
    },
    extractBackupResources: function (options, success, error) {
        exec(success, error, 'NoteNative', 'extractBackupResources', [options || {}]);
    },
    extractLegacyDatabase: function (options, success, error) {
        exec(success, error, 'NoteNative', 'extractLegacyDatabase', [options || {}]);
    },
    extractLegacyFiles: function (options, success, error) {
        exec(success, error, 'NoteNative', 'extractLegacyFiles', [options || {}]);
    },
    getOperationProgress: function (success, error) {
        exec(success, error, 'NoteNative', 'getOperationProgress', []);
    },
    cancelOperation: function (success, error) {
        exec(success, error, 'NoteNative', 'cancelOperation', []);
    },
    composeLongImage: function (options, success, error) {
        exec(success, error, 'NoteNative', 'composeLongImage', [options || {}]);
    },
    createPdfFromImages: function (options, success, error) {
        exec(success, error, 'NoteNative', 'createPdfFromImages', [options || {}]);
    },
    saveFileToMediaStore: function (options, success, error) {
        exec(success, error, 'NoteNative', 'saveFileToMediaStore', [options || {}]);
    },
    downloadFile: function (url, success, error) {
        exec(success, error, 'NoteNative', 'downloadFile', [url]);
    },
    openFile: function (options, success, error) {
        exec(success, error, 'NoteNative', 'openFile', [options || {}]);
    },
    shareFile: function (options, success, error) {
        exec(success, error, 'NoteNative', 'shareFile', [options || {}]);
    },
    setCalendarAlarm: function (options, success, error) {
        exec(success, error, 'NoteNative', 'setCalendarAlarm', [options || {}]);
    },
    listCalendarAlarms: function (success, error) {
        exec(success, error, 'NoteNative', 'listCalendarAlarms', []);
    },
    cancelCalendarAlarm: function (options, success, error) {
        exec(success, error, 'NoteNative', 'cancelCalendarAlarm', [options || {}]);
    },
    getCalendarAlarmStatus: function (success, error) {
        exec(success, error, 'NoteNative', 'getCalendarAlarmStatus', []);
    },
    restoreCalendarAlarms: function (success, error) {
        exec(success, error, 'NoteNative', 'restoreCalendarAlarms', []);
    },
    getCalendarReminderCalendars: function (success, error) {
        exec(success, error, 'NoteNative', 'getCalendarReminderCalendars', []);
    },
    openCalendarNotificationSettings: function (success, error) {
        exec(success, error, 'NoteNative', 'openCalendarNotificationSettings', []);
    }
};

module.exports = NoteNative;
