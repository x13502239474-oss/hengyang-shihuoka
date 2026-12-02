interface Env {
  GAME_ROOMS: {
    idFromName(name: string): unknown;
    get(id: unknown): { fetch(request: Request): Promise<Response> };
  };
}

export const onRequest = async (context: {
  request: Request;
  env: Env;
  params: { room?: string };
}): Promise<Response> => {
  const rawRoom = context.params.room ?? '';
  const roomCode = rawRoom.toUpperCase();

  if (!/^[A-Z0-9_-]{4,12}$/.test(roomCode)) {
    return new Response(JSON.stringify({ error: 'Invalid room code' }), {
      status: 400,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    });
  }

  const id = context.env.GAME_ROOMS.idFromName(roomCode);
  const stub = context.env.GAME_ROOMS.get(id);
  const forwardUrl = new URL(context.request.url);
  forwardUrl.searchParams.set('room', roomCode);
  return stub.fetch(new Request(forwardUrl.toString(), context.request));
};
