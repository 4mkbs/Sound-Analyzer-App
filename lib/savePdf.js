/** Opens the browser's print window, which can save the page as a PDF. */
export function savePdf(html) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;width:0;height:0;border:0";
    frame.title = "Report";
    frame.srcdoc = html;
    frame.onload = () => {
      try {
        // Removing the frame earlier would close the window in some browsers
        frame.contentWindow.onafterprint = () => setTimeout(() => frame.remove(), 1000);
        frame.contentWindow.print();
        resolve();
      } catch (error) {
        frame.remove();
        reject(error);
      }
    };
    document.body.append(frame);
  });
}
