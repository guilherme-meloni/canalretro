# CanalRetro para Android

O app é Kotlin nativo com Jetpack Compose e Media3. O projeto Capacitor existente em `android/` permanece intacto.

O APK de debug usa `com.canalretro.mobile.native` para coexistir com o app Capacitor. O APK release usa `com.canalretro.mobile`. Para atualizar uma instalação existente sem desinstalar, ele precisa ser assinado com a mesma keystore que assinou aquela instalação.

## Fase 1

- Campo para endereço HTTP/HTTPS do servidor, sem endereço fixo no APK.
- Endereço salvo em `SharedPreferences` com a chave `serverUrl`.
- Carregamento de `/api/canais` e da programação atual de cada canal.
- O Canal Retro consulta `/api/now`; os demais consultam `/api/canal/<slug>/now`.
- Capas e erros de conexão tratados na tela.

## Fase 2

- Toque em um canal abre o player nativo e inicia no ponto atual da transmissão.
- Player Media3 em um `MediaSessionService` com serviço em primeiro plano `mediaPlayback`.
- Notificação e tela bloqueada com título, canal, capa, play/pause e ação de pular.
- ExoPlayer administra o áudio focus e pausa quando o áudio é desconectado do fone.
- Atualização automática quando a grade muda para o próximo item.
- O botão de mídia `MEDIA_NEXT` solicita o próximo episódio via `POST /api/skip`.

## Fase 3

- Guia mostra o que está passando e o próximo programa de cada canal.
- Alternância entre vídeo e áudio. O modo só áudio usa `/stream-audio/...` e transcodifica para MP3 no servidor, sem enviar a faixa de vídeo ao telefone.
- Timer para pausar após 15, 30 ou 60 minutos, executado pelo serviço para continuar valendo com a tela apagada.
- O clique triplo para voltar/repetir não foi incluído porque o backend não tem uma rota para voltar a um item anterior na transmissão linear.

## Fases 4 e 5

- PiP de 16:9 ao sair do player enquanto um vídeo está tocando; o modo só áudio não abre janela PiP.
- Favorito selecionável pelo botão de estrela no guia.
- Widget de tela inicial com favorito/programa atual e controle play/pause. Toque no corpo abre o app; no botão alterna reprodução.
- Tile CanalRetro no painel de Configurações Rápidas. Adicione-o pelo editor de tiles do Android. Ele inicia/pausa o favorito.
- Ícone vetorial pixel art de TV retrô e identidade Gruvbox alinhada à paleta do PWA.
- Release exige assinatura local. O arquivo `keystore.properties` e keystores são ignorados pelo Git.

## Assinar o APK release

Copie `keystore.properties.example` para `keystore.properties` e preencha os dados localmente. O caminho da keystore pode ser absoluto. Não compartilhe nem faça commit desses arquivos. Use a keystore que assinou o pacote `com.canalretro.mobile` atualmente instalado; uma keystore diferente faz `adb install -r` falhar por incompatibilidade de assinatura.

```bash
cd android-native
cp keystore.properties.example keystore.properties
# Edite keystore.properties no editor local e informe as credenciais da sua keystore existente.
./gradlew assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk
```

O build release falha com uma mensagem clara enquanto a assinatura não estiver configurada. Se ainda não existir uma keystore, gerar uma nova não permitirá atualizar por cima do app assinado com a chave anterior.

O backend precisa ser atualizado e reiniciado para habilitar `/stream-audio/...`. As rotas chamam o FFmpeg já usado pelo servidor e entregam apenas o áudio.

## Compilar e instalar no Arch Linux

Instale o ADB se necessário e compile o APK de debug:

```bash
sudo pacman -S android-tools
cd android-native
./gradlew assembleDebug
```

Com o telefone conectado por USB e a depuração autorizada:

```bash
adb devices -l
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Se o Gradle der erro, confira a versão do Java (`java -version`); o módulo usa JVM 21. Para compilar o backend depois das alterações em `src/index.ts`, execute `npm run build` na raiz e reinicie o serviço CanalRetro.

O app nativo de teste fica instalado ao lado do app antigo. Como os dados são isolados por identificador de pacote, informe o endereço do servidor no app novo também.

Na primeira abertura, informe o IP ou hostname Tailscale, incluindo a porta se necessário, como `100.x.y.z:3000`. O esquema HTTP e a porta 3000 são assumidos quando não forem informados; também é possível usar um endereço HTTPS completo.
