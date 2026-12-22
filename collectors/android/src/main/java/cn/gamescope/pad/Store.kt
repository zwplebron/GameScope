package cn.gamescope.pad

import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import androidx.room.*
import android.security.keystore.*
import java.security.KeyStore
import javax.crypto.*
import javax.crypto.spec.GCMParameterSpec
import android.util.Base64

@Entity data class Segment(@PrimaryKey val start:Long,val end:Long)
@Dao interface Queue {
 @Insert(onConflict=OnConflictStrategy.IGNORE) fun add(rows:List<Segment>)
 @Query("SELECT * FROM Segment ORDER BY start LIMIT 100") fun batch():List<Segment>
 @Delete fun remove(rows:List<Segment>)
 @Query("SELECT COUNT(*) FROM Segment") fun size():Int
}
@Database(entities=[Segment::class],version=1,exportSchema=false)
abstract class Store: RoomDatabase(){abstract fun queue():Queue}
const val GAME="com.xih.fysg.pad"
fun Context.prefs()=getSharedPreferences("sync",Context.MODE_PRIVATE)
fun key():SecretKey {
 val ks=KeyStore.getInstance("AndroidKeyStore").apply{load(null)}
 val alias="gs.pad"
 return (ks.getKey(alias,null) as? SecretKey)?:KeyGenerator.getInstance("AES","AndroidKeyStore").apply{
 init(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
 .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
 }.generateKey()
}
fun Context.saveToken(t:String){
 val c=Cipher.getInstance("AES/GCM/NoPadding")
 c.init(Cipher.ENCRYPT_MODE,key())
 check(prefs().edit().putString("sealed",Base64.encodeToString(c.iv+c.doFinal(t.toByteArray()),Base64.NO_WRAP)).commit())
}
fun Context.token():String?{
 val b=Base64.decode(prefs().getString("sealed",null)?:return null,Base64.NO_WRAP)
 val c=Cipher.getInstance("AES/GCM/NoPadding")
 c.init(Cipher.DECRYPT_MODE,key(),GCMParameterSpec(128,b,0,12))
 return String(c.doFinal(b,12,b.size-12))
}
fun Context.collect(q:Queue):String{
 val p=prefs()
 val now=System.currentTimeMillis()-2000
 val last=p.getLong("last",now-86400000L)
 val from=maxOf(last,now-3*86400000L)
 var gap=last<from || last>now
 if(last>now)return "设备时钟回退，请检查时间"
 var start=if(gap)0L else p.getLong("open",0)
 val events=getSystemService(UsageStatsManager::class.java).queryEvents(from,now)?:error("locked")
 val e=UsageEvents.Event()
 val rows=mutableListOf<Segment>()
 while(events.hasNextEvent()){
 events.getNextEvent(e)
 val t=e.timeStamp/1000
 when(e.eventType){
 UsageEvents.Event.DEVICE_STARTUP -> {if(start>0)gap=true;start=0}
 UsageEvents.Event.ACTIVITY_RESUMED -> if(e.packageName==GAME)start=t
 UsageEvents.Event.ACTIVITY_PAUSED,UsageEvents.Event.ACTIVITY_STOPPED,
 UsageEvents.Event.SCREEN_NON_INTERACTIVE,UsageEvents.Event.KEYGUARD_SHOWN,UsageEvents.Event.DEVICE_SHUTDOWN -> {
 if(e.packageName!=GAME && e.eventType!=UsageEvents.Event.SCREEN_NON_INTERACTIVE && e.eventType!=UsageEvents.Event.KEYGUARD_SHOWN && e.eventType!=UsageEvents.Event.DEVICE_SHUTDOWN)continue
 if(start>0&&t>start){
 if(t-start<=86400)rows.add(Segment(start,t)) else gap=true
 }
 start=0
 }
 }
 }
 q.add(rows)
 check(p.edit().putLong("last",now).putLong("open",start).apply{if(gap)putBoolean("gap",true)}.commit())
 return if(p.getBoolean("gap",false))"部分历史可能缺失 · " else ""
}
