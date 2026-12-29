/**
 * Babylon.js 的可选远端 S3 资源加载器依赖 @aws-sdk/client-s3。
 * 桌面成品以 file:// 加载，无法解析裸模块名；本地不使用 S3 远端资源，
 * 因此以空实现替代，避免生产包白屏（体积与许可证均不受影响）。
 */
const S3Client = class {
  send(): Promise<never> {
    return Promise.reject(new Error('S3 远端资源加载在离线桌面版本中不可用'));
  }
};

export { S3Client };
export default { S3Client };
