/** Português → inglês. Regras das chaves em ../README.md. */
export default {
  // worker/index.ts
  'Contas e partidas pela internet não funcionam nesta prévia. Use o site oficial': 'Accounts and online matches don\'t work in this preview. Use the official site',
  'Sessão expirada. Entre de novo': 'Session expired. Log in again',
  'Não encontrado': 'Not found',
  'Erro no servidor: {}': 'Server error: {}',
  // worker/routes/auth.ts
  'Muitas tentativas. Espere 15 minutos e tente de novo': 'Too many attempts. Wait 15 minutes and try again',
  'Usuário deve ter de 3 a 24 letras, números, ponto, traço ou sublinhado': 'Usernames must be 3 to 24 letters, numbers, dots, hyphens or underscores',
  'A senha deve ter pelo menos 6 caracteres': 'The password must have at least 6 characters',
  'Esse usuário já existe. Escolha outro ou entre': 'That username is taken. Choose another one or log in',
  'Usuário ou senha incorretos': 'Wrong username or password',
  'Muitas tentativas. Tente de novo daqui a uma hora': 'Too many attempts. Try again in an hour',
  'Usuário ou código incorretos': 'Wrong username or code',
  'A conta de quem cuida do app não pode ser apagada por aqui': 'The account of the person who runs the app can\'t be deleted here',
  'Digite o nome da sua conta para confirmar': 'Type your account name to confirm',
  'Conta não encontrada': 'Account not found',
  'Senha incorreta': 'Wrong password',
  'Só para quem cuida do app': 'Only for the person who runs the app',
  'Essa conta não existe. Confira o usuário': 'That account doesn\'t exist. Check the username',
  // worker/routes/collection.ts
  'Cartas demais para salvar': 'Too many cards to save',
  'Formato inválido': 'Invalid format',
  // worker/routes/content.ts
  'Partida grande demais para compartilhar': 'Match too big to share',
  'Dados inválidos': 'Invalid data',
  'Muitos compartilhamentos seguidos. Tente mais tarde': 'Too many shares in a row. Try again later',
  'Replay não encontrado (pode ter expirado)': 'Replay not found (it may have expired)',
  'Muitas correções seguidas. Tente de novo mais tarde': 'Too many corrections in a row. Try again later',
  // worker/routes/decks.ts
  'Amigo inválido': 'Invalid friend',
  'Só dá para mandar deck para amigos': 'You can only send decks to friends',
  'Muitos decks enviados seguidos. Espere um pouco': 'Too many decks sent in a row. Wait a bit',
  'Deck recebido': 'Deck received',
  '{} mandou o deck "{}" para você. Abra em Meus decks → Amigos': '{} sent you the deck "{}". Open it in My decks → Friends',
  'Só dá para ver decks de amigos': 'You can only see friends\' decks',
  'Decks demais para salvar': 'Too many decks to save',
  // worker/routes/feedback.ts
  'Escreva um pouco mais (pelo menos 5 letras)': 'Write a little more (at least 5 letters)',
  'Muitas mensagens seguidas. Tente de novo daqui a uma hora': 'Too many messages in a row. Try again in an hour',
  'Mensagem inválida': 'Invalid message',
  'Mensagem não encontrada': 'Message not found',
  // worker/routes/friends.ts
  'Nome de conta inválido': 'Invalid account name',
  'Não achei essa conta. Confira o nome': 'Couldn\'t find that account. Check the name',
  'Lista de amigos cheia (100)': 'Friends list is full (100)',
  'Novo amigo': 'New friend',
  '{} adicionou você como amigo no Playmat Live': '{} added you as a friend on Playmat Live',
  'Convite inválido': 'Invalid invite',
  'Só dá para convidar amigos': 'You can only invite friends',
  'Muitos convites seguidos. Espere um pouco': 'Too many invites in a row. Wait a bit',
  'com cartas físicas': 'with physical cards',
  'Convite para jogar': 'Invitation to play',
  '{} chamou você para uma partida {}. Toque para entrar na sala': '{} invited you to a match {}. Tap to join the room',
  // worker/routes/goals.ts
  'Partidas inválidas': 'Invalid matches',
  'Partidas demais de uma vez': 'Too many matches at once',
  // worker/routes/oauth.ts
  'Login social não configurado': 'Social login isn\'t set up',
  'O login demorou demais ou veio de outro lugar. Tente de novo': 'Login took too long or came from somewhere else. Try again',
  // worker/routes/play.ts
  'Torneio grande demais': 'Tournament too big',
  'Não consegui criar o torneio. Tente de novo': 'Couldn\'t create the tournament. Try again',
  'Rodada {} começou': 'Round {} started',
  'Torneio "{}": sua mesa está pronta': 'Tournament "{}": your table is ready',
  // worker/routes/profile.ts
  'Perfil não encontrado': 'Profile not found',
  // worker/routes/push.ts
  'Aparelho inválido': 'Invalid device',
  // worker/services/deckImport.ts
  'Link inválido': 'Invalid link',
  'Ainda não leio links de {}. Use o botão de copiar/exportar lista do site e cole o texto aqui': 'I can\'t read links from {} yet. Use the site\'s copy/export list button and paste the text here',
  'Não consegui abrir esse link': 'Couldn\'t open that link',
  'Não achei a lista de cartas nessa página. Use o botão de copiar/exportar lista do site e cole o texto aqui': 'Couldn\'t find a card list on that page. Use the site\'s copy/export list button and paste the text here',
  'Não consegui criar a conta. Tente de novo': 'Couldn\'t create the account. Try again',
  'O Google não confirmou o login': 'Google didn\'t confirm the login',
  'Resposta do Google inválida': 'Invalid response from Google',
} satisfies Record<string, string>
