// Android : React Native n'a aucun délai réseau par défaut, et une connexion coupée (changement de réseau,
// téléphone en veille) est réutilisée sans fin. Un « ping » régulier la détecte et force une connexion neuve.
const { withMainApplication } = require('expo/config-plugins');

const IMPORTS = `import com.facebook.react.modules.network.OkHttpClientFactory
import com.facebook.react.modules.network.OkHttpClientProvider
import java.util.concurrent.TimeUnit
`;
const SETUP = `
    OkHttpClientProvider.setOkHttpClientFactory(OkHttpClientFactory {
      OkHttpClientProvider.createClientBuilder(this)
        .connectTimeout(10, TimeUnit.SECONDS)
        .pingInterval(5, TimeUnit.SECONDS)
        .build()
    })`;

function insert(source, anchor, text) {
  if (!source.includes(anchor)) throw new Error(`withConnectionCheck : « ${anchor} » introuvable dans MainApplication`);
  return source.replace(anchor, `${anchor}${text}`);
}

module.exports = (config) => withMainApplication(config, (mod) => {
  let source = mod.modResults.contents;
  if (!source.includes('setOkHttpClientFactory')) {
    source = insert(source, 'import android.content.res.Configuration\n', IMPORTS);
    source = insert(source, 'super.onCreate()', SETUP);
  }
  mod.modResults.contents = source;
  return mod;
});
