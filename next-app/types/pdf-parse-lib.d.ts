declare module "pdf-parse/lib/pdf-parse" {
  function pdfParse(dataBuffer: Buffer, options?: pdfParse.Options): Promise<pdfParse.Result>;

  namespace pdfParse {
    type Version = "default" | "v1.9.426" | "v1.10.100" | "v1.10.88" | "v2.0.550";

    interface Result {
      numpages: number;
      numrender: number;
      info: unknown;
      metadata: unknown;
      version: Version;
      text: string;
    }

    interface Options {
      pagerender?: (pageData: unknown) => string | Promise<string>;
      max?: number;
      version?: Version;
    }
  }

  export default pdfParse;
}
