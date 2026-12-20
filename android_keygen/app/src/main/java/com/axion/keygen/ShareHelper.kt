package com.axion.keygen

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import java.io.File
import java.nio.charset.StandardCharsets

object ShareHelper {
    fun copyText(context: Context, label: String, text: String) {
        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText(label, text))
    }

    fun readClipboardText(context: Context): String {
        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val clip = cm.primaryClip ?: return ""
        if (clip.itemCount == 0) return ""
        return clip.getItemAt(0).coerceToText(context)?.toString().orEmpty()
    }

    fun shareFileContent(
        context: Context,
        fileName: String,
        content: String,
        mimeType: String,
        chooserTitle: String,
    ) {
        val sharedDir = File(context.cacheDir, "shared").apply { mkdirs() }
        // Clean old temp files so stale licenses don't pile up in cache
        sharedDir.listFiles()?.forEach { file ->
            if (System.currentTimeMillis() - file.lastModified() > 3600_000L) {
                file.delete()
            }
        }
        val outFile = File(sharedDir, fileName)
        outFile.writeBytes(content.toByteArray(StandardCharsets.UTF_8))

        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", outFile)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = mimeType
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_SUBJECT, fileName)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, chooserTitle))
    }

    fun shareAxlic(context: Context, record: LicenseRecord) {
        val content = AxionCrypto.buildAxlicContent(record.licenseId, record.rawToken)
        shareFileContent(
            context = context,
            fileName = "${record.licenseId}.axlic",
            content = content,
            mimeType = "application/octet-stream",
            chooserTitle = "مشاركة ملف الترخيص ${record.licenseId}.axlic",
        )
    }

    fun sharePublicKey(context: Context, publicKeyPem: String) {
        shareFileContent(
            context = context,
            fileName = AxionCrypto.DEFAULT_PUBLIC_KEY_FILENAME,
            content = publicKeyPem,
            mimeType = "application/x-pem-file",
            chooserTitle = "مشاركة المفتاح العام axion_public_key.pem",
        )
    }
}
