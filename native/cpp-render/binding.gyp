{
  "targets": [
    {
      "target_name": "cpp_render",
      "sources": ["src/addon.cc", "src/ast_patch.cc", "src/codegen.cc"],
      "defines": ["NAPI_VERSION=8"],
      "conditions": [
        ["OS=='win'", {
          "msvs_settings": {
            "VCCLCompilerTool": {
              "AdditionalOptions": ["/std:c++17", "/EHsc", "/utf-8"]
            }
          }
        }],
        ["OS!='win'", {
          "cflags_cc": ["-std=c++17", "-fexceptions"],
          "xcode_settings": {
            "GCC_ENABLE_CPP_EXCEPTIONS": "YES"
          }
        }]
      ]
    }
  ]
}
