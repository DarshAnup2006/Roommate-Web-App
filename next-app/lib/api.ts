import { NextResponse } from "next/server";

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function message(messageText: string, init?: ResponseInit) {
  return NextResponse.json({ message: messageText }, init);
}

export function badRequest(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}

export function unauthorized(error = "Unauthorized") {
  return NextResponse.json({ error }, { status: 401 });
}

export function serverError(error = "Something went wrong") {
  return NextResponse.json({ error }, { status: 500 });
}

export async function route(handler: () => Promise<Response>) {
  try {
    return await handler();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Something went wrong";
    const status = /unauthorized|not authenticated/i.test(message) ? 401 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
