package org.samsara.app.player

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.graphics.Bitmap
import android.net.Uri
import android.os.ParcelFileDescriptor
import java.io.File
import java.io.FileNotFoundException
import java.security.MessageDigest

/**
 * Pictures of the covers the app draws itself. The system and other apps that show what's playing can't draw them, so they
 * get to see these. There's nothing else in here, and nothing can be changed.
 */
class CoverProvider : ContentProvider() {
  override fun onCreate() = true

  override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
    val name = uri.lastPathSegment.orEmpty()
    if (mode != "r" || !NAME.matches(name)) throw FileNotFoundException(uri.toString())
    return ParcelFileDescriptor.open(File(folder(context!!), name), ParcelFileDescriptor.MODE_READ_ONLY)
  }

  override fun getType(uri: Uri) = "image/png"
  override fun query(uri: Uri, columns: Array<String>?, where: String?, args: Array<String>?, order: String?): Cursor? = null
  override fun insert(uri: Uri, values: ContentValues?): Uri? = null
  override fun update(uri: Uri, values: ContentValues?, where: String?, args: Array<String>?) = 0
  override fun delete(uri: Uri, where: String?, args: Array<String>?) = 0

  companion object {
    private val NAME = Regex("[0-9a-f]{40}\\.png")

    private fun folder(context: Context) = File(context.cacheDir, "covers")

    private fun fileFor(context: Context, cover: String): File {
      val hash = MessageDigest.getInstance("SHA-1").digest(cover.toByteArray()).joinToString("") { "%02x".format(it) }
      return File(folder(context), "$hash.png")
    }

    private fun addressOf(context: Context, file: File) = "content://${context.packageName}.covers/${file.name}"

    /** Where the picture of this cover is, or an empty string if there's none yet. */
    fun find(context: Context, cover: String): String =
      fileFor(context, cover).takeIf(File::exists)?.let { addressOf(context, it) }.orEmpty()

    fun keep(context: Context, cover: String, picture: Bitmap): String {
      val file = fileFor(context, cover)
      file.parentFile?.mkdirs()
      // Named last, so nobody is shown half of one.
      val part = File.createTempFile("cover", null, file.parentFile)
      part.outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }
      part.renameTo(file)
      return addressOf(context, file)
    }
  }
}
