package org.samsara.app.device

import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import androidx.documentfile.provider.DocumentFile
import java.io.IOException
import org.json.JSONArray
import org.json.JSONObject

/** Starts among the documents. Left to itself it starts at the very top, which is the one place it then refuses. */
fun chooseFolderIntent(): Intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
  if (Build.VERSION.SDK_INT >= 26) {
    val documents = DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Documents")
    putExtra(DocumentsContract.EXTRA_INITIAL_URI, documents)
  }
}

/** A folder somebody chose, and what it's called. */
fun sayFolder(context: Context, folder: Uri): String =
  JSONObject().put("uri", folder.toString()).put("name", DocumentFile.fromTreeUri(context, folder)?.name.orEmpty()).toString()

/**
 * Saves texts in a folder. One that's there already may have been changed by hand since, so it's only written over if
 * that's what's wanted. Returns the names of those that were left as they are, though they say something else.
 */
fun saveTexts(files: ContentResolver, folder: Uri, texts: JSONArray, replace: Boolean): List<String> {
  val id = DocumentsContract.getTreeDocumentId(folder)
  val there = HashMap<String, Uri>()
  files.query(
    DocumentsContract.buildChildDocumentsUriUsingTree(folder, id),
    arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME), null, null, null,
  )?.use { rows ->
    while (rows.moveToNext()) {
      there[rows.getString(1).orEmpty().lowercase()] = DocumentsContract.buildDocumentUriUsingTree(folder, rows.getString(0))
    }
  }
  val left = ArrayList<String>()
  for (i in 0 until texts.length()) {
    val name = texts.getJSONObject(i).getString("name")
    val text = texts.getJSONObject(i).getString("text").toByteArray()
    val old = there[name.lowercase()]
    if (old != null) {
      if (files.openInputStream(old)?.use { it.readBytes() }.contentEquals(text)) continue
      if (!replace) {
        left += name
        continue
      }
    }
    val file = old
      ?: DocumentsContract.createDocument(files, DocumentsContract.buildDocumentUriUsingTree(folder, id), "text/markdown", name)
      ?: throw IOException("$name couldn't be made")
    // "t" cuts off what was longer before.
    files.openOutputStream(file, "wt")?.use { it.write(text) } ?: throw IOException("$name couldn't be written")
  }
  return left
}
