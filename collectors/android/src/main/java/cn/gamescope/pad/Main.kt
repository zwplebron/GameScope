package cn.gamescope.pad

import android.app.*
import android.content.*
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.widget.*
import androidx.room.Room
import androidx.work.*
import java.net.URL
import java.util.concurrent.TimeUnit
import javax.net.ssl.HttpsURLConnection
import org.json.*

fun Context.allowed()=getSystemService(AppOpsManager::class.java).unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS,android.os.Process.myUid(),packageName)==AppOpsManager.MODE_ALLOWED
fun post(origin:String,path:String,data:JSONObject,token:String?=null):JSONObject{
 val u=URL(origin)
 require(u.protocol=="https"&&u.host.isNotEmpty()&&u.userInfo==null&&u.query==null&&u.ref==null&&u.path.isEmpty())
 val c=URL("$origin/api/v1/$path").openConnection() as HttpsURLConnection
 try{
 c.connectTimeout=12000;c.readTimeout=15000;c.instanceFollowRedirects=false
 c.requestMethod="POST";c.doOutput=true
 c.setRequestProperty("Content-Type","application/json")
 c.setRequestProperty("x-gamescope","1")
 if(token!=null)c.setRequestProperty("Authorization","Bearer $token")
 c.outputStream.use{it.write(data.toString().toByteArray())}
 if(c.responseCode==401)throw SecurityException()
 if(c.responseCode!=200) throw java.net.ProtocolException("HTTP "+c.responseCode)
 return JSONObject(c.inputStream.bufferedReader().use{it.readText()})
 }finally{c.disconnect()}
}
class Sync(ctx:Context,params:WorkerParameters): Worker(ctx,params){
 companion object{private val lock=Any()}
 override fun doWork():Result=synchronized(lock){
 val ctx=applicationContext
 val p=ctx.prefs()
 fun status(s:String){p.edit().putString("status",s).apply()}
 if(!ctx.allowed()){if(p.contains("last"))p.edit().putBoolean("gap",true).remove("open").apply();status("请开启使用情况访问权限，期间可能缺失记录");return@synchronized Result.success()}
 val store=Room.databaseBuilder(ctx,Store::class.java,"pad.db").build()
 val q=store.queue()
 try{
 val warning=ctx.collect(q)
 val token=ctx.token()
 if(warning.startsWith("设备时钟")){status(warning);return@synchronized Result.retry()}
 if(token==null){status(warning+"尚未配对 · 待上传 "+q.size());return@synchronized Result.success()}
 var added=0
 do{
 val batch=q.batch()
 val rows=JSONArray()
 for(s in batch)rows.put(JSONObject().put("start",s.start).put("end",s.end))
 val result=post(p.getString("origin","")!!,"ingest/activities",JSONObject().put("rows",rows),token)
 check(result.getInt("ack")==batch.size)
 added+=result.getInt("added")
 q.remove(batch)
 }while(q.size()>0&&!isStopped)
 status(android.text.format.DateFormat.format("MM-dd HH:mm:ss",System.currentTimeMillis()).toString()+" · "+warning+"已同步 · 新增 $added 条 · 待上传 "+q.size())
 Result.success()
 }catch(e:SecurityException){status("请重新配对 · 本地保留 "+q.size());Result.success()}
 catch(e:Exception){
 val reason=if(e is java.net.ProtocolException && e.message?.matches(Regex("HTTP [0-9]{3}"))==true)e.message else e.javaClass.simpleName
 status("同步失败 "+reason+" · 待重试 "+q.size())
 if(tags.contains("network-retry")) Result.retry() else {
 // Keep the next local collection independent of upload backoff.
 WorkManager.getInstance(ctx).enqueueUniqueWork("upload-retry",ExistingWorkPolicy.KEEP,
 OneTimeWorkRequestBuilder<Sync>().addTag("network-retry")
 .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
 .setBackoffCriteria(BackoffPolicy.LINEAR,1,TimeUnit.MINUTES)
 .setInitialDelay(1,TimeUnit.MINUTES).build())
 Result.success()
 }
 }
 finally{store.close()}
 }
}
class Main:Activity(), SharedPreferences.OnSharedPreferenceChangeListener{
 lateinit var state:TextView
 lateinit var code:EditText
 lateinit var host:EditText
 fun refresh(){
 val msg=prefs().getString("status",null)
 state.text=when{
 !allowed()->"请开启使用情况访问权限"
 msg==null || msg.startsWith("请开启")->"权限已开启 · "+if(prefs().contains("sealed"))"可立即同步" else "请使用网页配对码"
 else->"权限已开启 · "+msg
 }
 }
 override fun onSharedPreferenceChanged(p:SharedPreferences,k:String?){refresh()}
 override fun onResume(){super.onResume();prefs().registerOnSharedPreferenceChangeListener(this);refresh()}
 override fun onPause(){prefs().unregisterOnSharedPreferenceChangeListener(this);super.onPause()}
 fun sync(){WorkManager.getInstance(this).enqueueUniqueWork("now",ExistingWorkPolicy.REPLACE,OneTimeWorkRequestBuilder<Sync>().build())}
 override fun onCreate(b:Bundle?){
 super.onCreate(b)
 val col=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(48,28,48,36)}
 fun label(s:String,size:Float=16f)=TextView(this).apply{text=s;textSize=size;setPadding(8,8,8,8);col.addView(this)}
 fun button(s:String,f:()->Unit){col.addView(Button(this).apply{text=s;setOnClickListener{f()}})}
 label("GameScope   /   封叶三国 · 手柄版",24f).setTextColor(0xffb9fc79.toInt())
 label("仅上传手柄版前台起止时间。首次回查最多 24 小时，之后约每 15 分钟检查一次，系统休眠可能延迟。")
 state=label("")
 button("1   开启使用情况访问权限"){
 try{startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS,Uri.parse("package:$packageName")))}
 catch(e:Exception){startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))}
 }
 host=EditText(this).apply{hint="GameScope HTTPS 地址";setSingleLine();setText(prefs().getString("origin",BuildConfig.SERVER));col.addView(this)}
 code=EditText(this).apply{hint="网页设置 → 同步与导入 → 生成配对码";setSingleLine();isSaveEnabled=false;col.addView(this)}
 button("2   配对并同步"){
 val origin=host.text.toString().trim().trimEnd('/')
 val value=code.text.toString().trim().lowercase()
 code.setText("")
 state.text="正在配对…"
 Thread{
 try{
 val token=post(origin,"devices/pair",JSONObject().put("code",value)).getString("token")
 require(token.matches(Regex("[a-f0-9]{64}")))
 prefs().edit().remove("sealed").putString("origin",origin).commit()
 saveToken(token)
 prefs().edit().putString("status","配对成功").apply()
 sync()
 }catch(e:Exception){runOnUiThread{state.text="配对失败，请检查地址、网络和配对码"}}
 }.start()
 }
 button("立即同步"){if(!allowed())refresh() else {state.text="正在检查…";sync()}}
 setContentView(ScrollView(this).apply{addView(col)})
 WorkManager.getInstance(this).cancelUniqueWork("periodic")
 WorkManager.getInstance(this).enqueueUniquePeriodicWork("collect-v2",ExistingPeriodicWorkPolicy.KEEP,PeriodicWorkRequestBuilder<Sync>(15,TimeUnit.MINUTES).build())
 }
}
